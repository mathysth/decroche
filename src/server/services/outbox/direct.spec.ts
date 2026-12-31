/** Envoi au clic, réponses et ouvertures, sur une vraie base jetable ; seuls le SMTP et l'IMAP sont simulés */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-direct-'));
  process.env.MAILBOX_ENCRYPTION_KEY = 'a'.repeat(64);
  process.env.ALLOWED_HOSTS = 'localhost,crm.exemple.fr';
});

import { db } from '../../db/index.js';
import { addEvent, getEvents, getLeadRow, insertLead, toSummary } from '../../db/leads.js';
import { SmtpSender } from '../senders/smtp.js';
import { sendNow } from './deliver.js';
import { addMailbox, cleanPassword, mailboxAccount } from './mailboxes.js';
import { handleMessage } from './poller.js';
import { getMailboxRow, sentCountOnDay } from './store.js';
import { sendTestEmail } from './test-email.js';
import { opensByMessageId, publicOrigin, recordOpen, type SentEmailRow } from './tracking.js';

const send = vi.spyOn(SmtpSender.prototype, 'send');
const NOW = new Date('2027-01-12T09:00:00.000Z');
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const BROWSER = 'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15';
vi.useFakeTimers({ toFake: ['Date'], now: NOW });
afterAll(() => vi.useRealTimers());

let leadId: number;
let mailboxId: number;
const tracked = () => db().prepare('SELECT * FROM sent_emails').get() as unknown as SentEmailRow;
const write = (extra: Partial<Parameters<typeof sendNow>[0]> = {}) =>
  sendNow(
    {
      leadId,
      mailboxId,
      kind: null,
      to: 'client@studio.fr',
      subject: 'Bonjour',
      body: 'Un mot.',
      language: 'fr',
      track: true,
      ...extra,
    },
    () => addEvent(leadId, 'message_sent', 'Bonjour\n\nUn mot.'),
  );

beforeEach(() => {
  db().exec(
    'DELETE FROM inbound_emails; DELETE FROM sent_emails; DELETE FROM mailboxes; DELETE FROM do_not_contact; DELETE FROM leads;',
  );
  send.mockReset();
  send.mockImplementation(async (email) => ({
    mode: 'sent',
    providerMessageId: email.messageId!,
    sentAt: NOW.toISOString(),
  }));
  mailboxId = addMailbox({
    provider: 'google',
    address: 'moi@exemple.fr',
    login: null,
    displayName: 'Moi',
    appPassword: 'abcdefgh',
    dailyCap: 20,
  });
  leadId = insertLead({
    name: 'Studio',
    website: null,
    email: 'client@studio.fr',
    phone: null,
    city: null,
    notes: null,
    source: 'test',
  });
});

describe('envoi au clic', () => {
  it('répond dans le fil du message ouvert, pas à la suite d’un autre sujet', async () => {
    await write({ subject: 'Un autre sujet' });
    await write({ subject: 'Re: Devis', thread: ['<a@x>', '<b@x>'] });
    expect(send.mock.calls[1]![0]).toMatchObject({
      inReplyTo: '<b@x>',
      references: ['<a@x>', '<b@x>'],
    });
  });

  it('part avec son image et rejoint la conversation', async () => {
    await write();
    const [email] = send.mock.calls[0]!;
    expect(email.html).toContain(`https://crm.exemple.fr/i/${tracked().token}.gif`);
    expect(email.body).not.toContain('/i/');
    expect(getEvents(leadId)[0]).toMatchObject({ kind: 'message_sent', opens: { opens: 0 } });
    expect(sentCountOnDay(mailboxId, '2027-01-12')).toBe(1);
  });

  it('sans suivi : pas d’image, aucun compte, mais sa réponse est reconnue', async () => {
    await write({ track: false });
    expect(send.mock.calls[0]![0].html).not.toContain('/i/');
    expect(toSummary(getLeadRow(leadId)).sentEmails).toBeNull();
    expect(getEvents(leadId)[0]!.opens).toBeNull();
    const source = `From: patron@studio.fr\r\nIn-Reply-To: ${tracked().message_id}\r\n\r\nOui\r\n`;
    const { kind } = await handleMessage(getMailboxRow(mailboxId)!, '1', 9, Buffer.from(source));
    expect(kind).toBe('reply');
    expect(getLeadRow(leadId).reply_at).toBeTruthy();
  });

  it('l’e-mail de test se suit aussi', async () => {
    const { messageId } = await sendTestEmail(mailboxId, 'moi@ailleurs.fr');
    expect(send.mock.calls[0]![0].html).toContain(`/i/${tracked().token}.gif`);
    recordOpen(tracked().token, BROWSER, later(5));
    expect(opensByMessageId([messageId]).get(messageId)).toMatchObject({ opens: 1 });
  });

  it('refusé : rien n’est noté', async () => {
    send.mockRejectedValueOnce(Object.assign(new Error('refusé'), { responseCode: 550 }));
    await expect(write()).rejects.toThrow('n’est pas parti');
    expect(tracked()).toBeUndefined();
    expect(getEvents(leadId)).toEqual([]);
  });

  it('coupure en plein envoi : pas noté, mais sa réponse compte', async () => {
    send.mockRejectedValueOnce(Object.assign(new Error('coupé'), { command: 'DATA' }));
    await expect(write()).rejects.toThrow('peut-être parti');
    const source = `From: patron@studio.fr\r\nIn-Reply-To: ${tracked().message_id}\r\n\r\nD’accord\r\n`;
    const { kind } = await handleMessage(getMailboxRow(mailboxId)!, '1', 1, Buffer.from(source));
    expect(kind).toBe('reply');
    expect(getLeadRow(leadId).reply_at).toBeTruthy();
  });

  it('ne part pas deux fois en même temps', async () => {
    const results = await Promise.allSettled([write(), write()]);
    expect(results.map(({ status }) => status)).toEqual(['fulfilled', 'rejected']);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('un rebond sans adresse n’en bloque aucune quand il y en avait plusieurs', async () => {
    await write({ to: 'client@studio.fr, autre@studio.fr' });
    const reply = 'From: autre@studio.fr\r\nSubject: Re: Bonjour\r\n\r\nOui\r\n';
    const { kind } = await handleMessage(getMailboxRow(mailboxId)!, '1', 2, Buffer.from(reply));
    expect(kind).toBe('reply');
  });

  it('ne garde pas le courrier des autres', async () => {
    const source = 'From: ami@ailleurs.fr\r\nSubject: Privé\r\n\r\nSecret\r\n';
    await handleMessage(getMailboxRow(mailboxId)!, '1', 3, Buffer.from(source));
    expect(db().prepare('SELECT kind, subject, excerpt FROM inbound_emails').get()).toEqual({
      kind: 'unmatched_reply',
      subject: null,
      excerpt: null,
    });
  });
});

describe('ouvertures', () => {
  it('compte les vraies, regroupe celles de la même minute', async () => {
    await write();
    const { token } = tracked();
    recordOpen(token, BROWSER, later(5));
    recordOpen(token, BROWSER, later(5.5));
    recordOpen(token, BROWSER, later(90));
    recordOpen('inconnu', BROWSER, later(90));
    expect(toSummary(getLeadRow(leadId)).sentEmails).toEqual({
      sent: 1,
      opened: 1,
      maybe: 0,
      last: {
        sentAt: NOW.toISOString(),
        openedAt: later(5).toISOString(),
        lastOpenedAt: later(90).toISOString(),
        opens: 2,
        maybeOpenedAt: null,
      },
    });
  });

  it('met à part celles d’une machine', async () => {
    await write();
    recordOpen(tracked().token, 'Mozilla/5.0', later(5));
    expect(tracked()).toMatchObject({ opens: 0, opened_at: null });
    expect(tracked().maybe_opened_at).toBeTruthy();
  });

  it('ne compte plus rien après sa réponse, qui cite notre message', async () => {
    await write();
    const source = `From: client@studio.fr\r\nIn-Reply-To: ${tracked().message_id}\r\n\r\nOui\r\n`;
    await handleMessage(getMailboxRow(mailboxId)!, '1', 4, Buffer.from(source));
    recordOpen(tracked().token, BROWSER, later(60));
    expect(tracked().opens).toBe(0);
  });
});

it('n’utilise que l’adresse publique de Décroche', () => {
  expect(publicOrigin(['localhost', '127.0.0.1', '[::1]'])).toBeNull();
  expect(publicOrigin(['localhost', 'crm.exemple.fr'])).toBe('https://crm.exemple.fr');
});

it('ne touche pas au mot de passe d’une boîte Hostinger', () => {
  expect(cleanPassword('mon mot 1', 'hostinger')).toBe('mon mot 1');
  expect(cleanPassword('abcd efgh', 'google')).toBe('abcdefgh');
});

it('se connecte avec la vraie boîte quand l’adresse d’envoi est un alias', () => {
  const add = (address: string, login: string | null) =>
    mailboxAccount(
      getMailboxRow(
        addMailbox({
          provider: 'hostinger',
          address,
          login,
          displayName: 'Moi',
          appPassword: 'abcdefgh',
          dailyCap: 20,
        }),
      )!,
    );
  expect(add('alias@exemple.fr', 'Contact@exemple.fr')).toMatchObject({
    address: 'alias@exemple.fr',
    login: 'contact@exemple.fr',
  });
  expect(add('contact@exemple.fr', null).login).toBe('contact@exemple.fr');
});

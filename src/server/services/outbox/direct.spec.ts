/** Sending on click, replies and opens, on a real throwaway database; only SMTP and IMAP are simulated */

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.MAILBOX_ENCRYPTION_KEY = 'a'.repeat(64);
  process.env.ALLOWED_HOSTS = 'localhost,crm.exemple.fr';
});

import { db } from '../../db/index.js';
import { addEvent, getEvents, getLeadRow, insertLead, toSummary } from '../../db/leads.js';
import {
  doNotContact,
  inboundEmails,
  leads,
  mailboxes,
  sentEmails,
} from '../../db/schema/index.js';
import { SmtpSender } from '../senders/smtp.js';
import { sendNow } from './deliver.js';
import { addMailbox, cleanPassword, mailboxAccount } from './mailboxes.js';
import { handleMessage } from './poller.js';
import { getMailboxRow, sentCountOnDay } from './store.js';
import { sendTestEmail } from './test-email.js';
import { opensByMessageId, publicOrigin, recordOpen } from './tracking.js';

const send = vi.spyOn(SmtpSender.prototype, 'send');
const NOW = new Date('2027-01-12T09:00:00.000Z');
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const BROWSER = 'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15';
vi.useFakeTimers({ toFake: ['Date'], now: NOW });
afterAll(() => vi.useRealTimers());

let leadId: number;
let mailboxId: number;
const tracked = () => db().select().from(sentEmails).get()!;
const write = (extra: Partial<Parameters<typeof sendNow>[0]> = {}) =>
  sendNow(
    {
      leadId,
      mailboxId,
      kind: null,
      to: 'client@studio.fr',
      subject: 'Hello',
      body: 'A quick note.',
      language: 'fr',
      track: true,
      ...extra,
    },
    () => addEvent(leadId, 'message_sent', 'Hello\n\nA quick note.'),
  );

beforeEach(() => {
  for (const table of [inboundEmails, sentEmails, mailboxes, doNotContact, leads])
    db().delete(table).run();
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
    displayName: 'Me',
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

describe('sending on click', () => {
  it('replies in the thread of the open message, not after another subject', async () => {
    await write({ subject: 'Another subject' });
    await write({ subject: 'Re: Quote', thread: ['<a@x>', '<b@x>'] });
    expect(send.mock.calls[1]![0]).toMatchObject({
      inReplyTo: '<b@x>',
      references: ['<a@x>', '<b@x>'],
    });
  });

  it('goes out with its image and joins the conversation', async () => {
    await write();
    const [email] = send.mock.calls[0]!;
    expect(email.html).toContain(`https://crm.exemple.fr/i/${tracked().token}.gif`);
    expect(email.body).not.toContain('/i/');
    expect(getEvents(leadId)[0]).toMatchObject({ kind: 'message_sent', opens: { opens: 0 } });
    expect(sentCountOnDay(mailboxId, '2027-01-12')).toBe(1);
  });

  it('without tracking: no image, no count, but their reply is recognized', async () => {
    await write({ track: false });
    expect(send.mock.calls[0]![0].html).not.toContain('/i/');
    expect(toSummary(getLeadRow(leadId)).sentEmails).toBeNull();
    expect(getEvents(leadId)[0]!.opens).toBeNull();
    const source = `From: patron@studio.fr\r\nIn-Reply-To: ${tracked().message_id}\r\n\r\nOui\r\n`;
    const { kind } = await handleMessage(getMailboxRow(mailboxId)!, '1', 9, Buffer.from(source));
    expect(kind).toBe('reply');
    expect(getLeadRow(leadId).reply_at).toBeTruthy();
  });

  it('the test email is tracked too', async () => {
    const { messageId } = await sendTestEmail(mailboxId, 'moi@ailleurs.fr');
    expect(send.mock.calls[0]![0].html).toContain(`/i/${tracked().token}.gif`);
    recordOpen(tracked().token, BROWSER, later(5));
    expect(opensByMessageId([messageId]).get(messageId)).toMatchObject({ opens: 1 });
  });

  it('refused: nothing is recorded', async () => {
    send.mockRejectedValueOnce(Object.assign(new Error('refused'), { responseCode: 550 }));
    await expect(write()).rejects.toThrow('didn’t go out');
    expect(tracked()).toBeUndefined();
    expect(getEvents(leadId)).toEqual([]);
  });

  it('cut off mid-send: not recorded, but their reply counts', async () => {
    send.mockRejectedValueOnce(Object.assign(new Error('cut off'), { command: 'DATA' }));
    await expect(write()).rejects.toThrow('may have gone out');
    const source = `From: patron@studio.fr\r\nIn-Reply-To: ${tracked().message_id}\r\n\r\nD’accord\r\n`;
    const { kind } = await handleMessage(getMailboxRow(mailboxId)!, '1', 1, Buffer.from(source));
    expect(kind).toBe('reply');
    expect(getLeadRow(leadId).reply_at).toBeTruthy();
  });

  it('doesn’t go out twice at the same time', async () => {
    const results = await Promise.allSettled([write(), write()]);
    expect(results.map(({ status }) => status)).toEqual(['fulfilled', 'rejected']);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('a bounce with no address blocks none of them when there were several', async () => {
    await write({ to: 'client@studio.fr, other@studio.fr' });
    const reply = 'From: other@studio.fr\nSubject: Re: Hello\n\nYes\n';
    const { kind } = await handleMessage(getMailboxRow(mailboxId)!, '1', 2, Buffer.from(reply));
    expect(kind).toBe('reply');
  });

  it('doesn’t keep other people’s mail', async () => {
    const source = 'From: friend@ailleurs.fr\nSubject: Private\n\nSecret\n';
    await handleMessage(getMailboxRow(mailboxId)!, '1', 3, Buffer.from(source));
    const { kind, subject, excerpt } = inboundEmails;
    expect(db().select({ kind, subject, excerpt }).from(inboundEmails).get()).toEqual({
      kind: 'unmatched_reply',
      subject: null,
      excerpt: null,
    });
  });
});

describe('ouvertures', () => {
  it('counts the real ones, groups those from the same minute', async () => {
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

  it('sets aside those from a machine', async () => {
    await write();
    recordOpen(tracked().token, 'Mozilla/5.0', later(5));
    expect(tracked()).toMatchObject({ opens: 0, opened_at: null });
    expect(tracked().maybe_opened_at).toBeTruthy();
  });

  it('counts nothing more after their reply, which quotes our message', async () => {
    await write();
    const source = `From: client@studio.fr\r\nIn-Reply-To: ${tracked().message_id}\r\n\r\nOui\r\n`;
    await handleMessage(getMailboxRow(mailboxId)!, '1', 4, Buffer.from(source));
    recordOpen(tracked().token, BROWSER, later(60));
    expect(tracked().opens).toBe(0);
  });
});

it('only uses Décroche’s public address', () => {
  expect(publicOrigin(['localhost', '127.0.0.1', '[::1]'])).toBeNull();
  expect(publicOrigin(['localhost', 'crm.exemple.fr'])).toBe('https://crm.exemple.fr');
});

it('doesn’t touch the password of a Hostinger mailbox', () => {
  expect(cleanPassword('my word 1', 'hostinger')).toBe('my word 1');
  expect(cleanPassword('abcd efgh', 'google')).toBe('abcdefgh');
});

it('signs in with the real mailbox when the sending address is an alias', () => {
  const add = (address: string, login: string | null) =>
    mailboxAccount(
      getMailboxRow(
        addMailbox({
          provider: 'hostinger',
          address,
          login,
          displayName: 'Me',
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

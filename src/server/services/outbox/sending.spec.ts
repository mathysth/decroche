/** File, validation, envoi et lecture sur une vraie base jetable ; seul le SMTP est simulé */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-sending-'));
  process.env.MAILBOX_ENCRYPTION_KEY = 'a'.repeat(64);
});

import { DEFAULT_SENDING_SETTINGS } from '../../../shared/outbox.js';
import { EMAIL_KINDS } from '../../../shared/types.js';
import { db } from '../../db/index.js';
import {
  getLeadRow,
  insertLead,
  recordEmailSent,
  saveGeneratedText,
  updateLead,
} from '../../db/leads.js';
import { statusFor } from '../../db/statuses.js';
import { SmtpSender } from '../senders/smtp.js';
import { addAlias, addMailbox, editMailbox, mailboxAccount } from './mailboxes.js';
import { handleMessage, isDatabaseOutage } from './poller.js';
import { markInterruptedSends, sendDueEmails } from './scheduler.js';
import {
  approveEmails,
  enqueueLeads,
  retryEmail,
  startFollowUps,
  stopSequenceById,
} from './sequences.js';
import { saveSendingSettings, sendingSettings } from './settings.js';
import {
  deleteMailbox,
  getMailboxRow,
  getSequenceRow,
  insertSequence,
  latestSequence,
  mailboxesFor,
  preferMailbox,
  sequenceEmails,
  updateSequence,
} from './store.js';

const send = vi.spyOn(SmtpSender.prototype, 'send');
/** Un mardi ouvré, 10 h à Paris */
const NOW = new Date('2027-01-12T09:00:00.000Z');
vi.useFakeTimers({ toFake: ['Date'], now: NOW });
afterAll(() => vi.useRealTimers());
let leadId: number;
let mailboxId: number;

beforeEach(() => {
  db().exec(
    'DELETE FROM inbound_emails; DELETE FROM email_sequences; DELETE FROM mailboxes; DELETE FROM do_not_contact; DELETE FROM leads;',
  );
  send.mockReset();
  send.mockImplementation(async (email) => ({
    mode: 'sent',
    providerMessageId: email.messageId!,
    sentAt: NOW.toISOString(),
  }));
  saveSendingSettings({ ...DEFAULT_SENDING_SETTINGS, dryRun: false });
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
  updateLead(leadId, { journey: 'email_first' });
  for (const kind of EMAIL_KINDS)
    saveGeneratedText(leadId, kind, { subject: 'Bonjour', body: 'Texte', language: 'fr' });
});

const emails = () => sequenceEmails(latestSequence(leadId)!.id);
const queued = async () => {
  expect((await enqueueLeads([leadId])).done).toEqual([leadId]);
  return emails()[0]!;
};
/** E-mail validé et échu */
const due = async () => {
  const email = await queued();
  expect((await approveEmails([email.id])).done).toEqual([email.id]);
  makeDue();
  return emails()[0]!;
};
const makeDue = () =>
  db()
    .prepare("UPDATE outgoing_emails SET scheduled_for = ? WHERE status = 'scheduled'")
    .run(new Date(NOW.getTime() - 60_000).toISOString());

describe('actions simultanées', () => {
  it('deux mises en file ne créent qu’une séquence', async () => {
    const reports = await Promise.all([enqueueLeads([leadId]), enqueueLeads([leadId])]);
    expect(reports.flatMap((report) => report.done)).toEqual([leadId]);
    expect(reports.flatMap((report) => report.skipped)[0]?.reason).toContain('déjà prêts');
    expect(() => insertSequence(leadId, true)).toThrow('déjà prêts');
  });

  it('une validation ne réactive pas des envois arrêtés entre-temps', async () => {
    const email = await queued();
    const approval = approveEmails([email.id]);
    stopSequenceById(email.sequence_id);
    expect((await approval).done).toEqual([]);
    expect(latestSequence(leadId)!.status).toBe('canceled');
    expect(emails()[0]!.status).toBe('canceled');
  });

  it('deux validations n’en font qu’une', async () => {
    const email = await queued();
    const reports = await Promise.all([approveEmails([email.id]), approveEmails([email.id])]);
    expect(reports.flatMap((report) => report.done)).toEqual([email.id]);
  });

  it.each([
    ['arrêt', () => stopSequenceById(latestSequence(leadId)!.id)],
    ['pause', () => saveSendingSettings({ ...sendingSettings(), paused: true })],
    ['client clos', () => updateLead(leadId, { status: statusFor('ne_plus_contacter') })],
    ['adresse changée', () => updateLead(leadId, { email: 'autre@studio.fr' })],
  ])('rien ne part après un changement pendant la préparation : %s', async (_, change) => {
    await due();
    const pass = sendDueEmails(NOW);
    change();
    await pass;
    expect(send).not.toHaveBeenCalled();
  });
});

describe('envoi', () => {
  it('envoie une fois et programme la relance', async () => {
    await due();
    await sendDueEmails(NOW);
    await sendDueEmails(NOW);
    expect(send).toHaveBeenCalledTimes(1);
    expect(emails().map((email) => email.status)).toEqual(['sent', 'scheduled']);
  });

  it('ne programme rien si les envois sont arrêtés pendant le départ', async () => {
    const email = await due();
    send.mockImplementationOnce(async () => {
      stopSequenceById(email.sequence_id);
      return { mode: 'sent', providerMessageId: '', sentAt: NOW.toISOString() };
    });
    await sendDueEmails(NOW);
    expect(emails().map(({ status }) => status)).toEqual(['sent']);
  });

  it('refus passager : nouvel essai avec le même Message-ID', async () => {
    await due();
    send.mockRejectedValueOnce(
      Object.assign(new Error('occupé'), { responseCode: 421, command: 'MAIL FROM' }),
    );
    await sendDueEmails(NOW);
    expect(emails()[0]!.status).toBe('scheduled');
    makeDue();
    await sendDueEmails(NOW);
    const [first, second] = send.mock.calls.map(([email]) => email.messageId);
    expect(first).toBeTruthy();
    expect(second).toBe(first);
  });

  it('coupure en plein message : à vérifier, jamais renvoyé seul', async () => {
    const email = await due();
    send.mockRejectedValueOnce(
      Object.assign(new Error('Connection closed'), { code: 'ECONNECTION', command: 'CONN' }),
    );
    await sendDueEmails(NOW);
    makeDue();
    await sendDueEmails(NOW);
    expect(send).toHaveBeenCalledTimes(1);
    expect(emails()[0]).toMatchObject({ status: 'failed' });
    expect(emails()[0]!.error).toContain('Messages envoyés');
    // Il était bien arrivé : la réponse « stop » compte
    const source = `From: patron@studio.fr\r\nIn-Reply-To: ${emails()[0]!.message_id}\r\nSubject: Re: Bonjour\r\n\r\nstop\r\n`;
    const { kind } = await handleMessage(getMailboxRow(mailboxId)!, '1', 1, Buffer.from(source));
    expect(kind).toBe('unsubscribe');
    expect(getLeadRow(email.lead_id).status).toBe('ne_plus_contacter');
  });

  it('une erreur d’écriture après l’envoi ne le fait pas repartir', async () => {
    await due();
    db().exec(
      "CREATE TEMP TRIGGER broken BEFORE INSERT ON outgoing_emails BEGIN SELECT RAISE(ABORT, 'panne'); END;",
    );
    try {
      await sendDueEmails(NOW);
    } finally {
      db().exec('DROP TRIGGER broken;');
    }
    await sendDueEmails(NOW);
    expect(send).toHaveBeenCalledTimes(1);
    expect(emails().map((email) => email.status)).toEqual(['sent']);
    expect(latestSequence(leadId)!.status).toBe('stopped');
  });

  it('refuse de reprendre une ancienne série quand une nouvelle est ouverte', async () => {
    const email = await due();
    db().exec("UPDATE outgoing_emails SET status = 'sending'");
    markInterruptedSends();
    expect(getSequenceRow(email.sequence_id)!.stop_reason).toBe('failed');
    insertSequence(leadId, false);
    expect(() => retryEmail(email.id)).toThrow('déjà prêts');
    expect(() => updateSequence(email.sequence_id, { status: 'active' })).toThrow('déjà prêts');
  });
});

describe('relances allumées après un premier e-mail envoyé à la main', () => {
  const DAY = 86_400_000;
  const sentDaysAgo = (days: number) => {
    vi.setSystemTime(NOW.getTime() - days * DAY);
    recordEmailSent(leadId, 'email_after_call', 'Bonjour');
    vi.setSystemTime(NOW);
  };

  it('programme la relance 1, trois jours après le premier', async () => {
    sentDaysAgo(0);
    await startFollowUps(leadId);
    const [email] = emails();
    expect(email).toMatchObject({ step: 'follow_up', status: 'scheduled', dry_run: 0 });
    expect(email!.scheduled_for!.slice(0, 10)).toBe('2027-01-15');
  });

  it('allumées tard, elles ne partent pas toutes le même jour', async () => {
    sentDaysAgo(40);
    await startFollowUps(leadId);
    makeDue();
    await sendDueEmails(NOW);
    expect(send).toHaveBeenCalledTimes(1);
    expect(emails()[1]!.step).toBe('follow_up_2');
    // Quatre jours plus tard, un samedi : le lundi suivant
    expect(emails()[1]!.scheduled_for!.slice(0, 10)).toBe('2027-01-18');
  });

  it('s’éteignent et se rallument', async () => {
    sentDaysAgo(0);
    await startFollowUps(leadId);
    stopSequenceById(latestSequence(leadId)!.id);
    expect(emails()[0]!.status).toBe('canceled');
    await startFollowUps(leadId);
    expect(emails()[0]!.status).toBe('scheduled');
    await expect(startFollowUps(leadId)).rejects.toThrow('déjà prêts');
  });

  it('refusées sans premier e-mail, ou quand il a répondu', async () => {
    await expect(startFollowUps(leadId)).rejects.toThrow('pas de relance');
    sentDaysAgo(1);
    updateLead(leadId, { reply_at: NOW.toISOString() });
    await expect(startFollowUps(leadId)).rejects.toThrow('répondu');
  });
});

describe('alias', () => {
  it('se connecte comme sa boîte et suit son mot de passe', () => {
    const alias = addAlias(mailboxId, { address: 'autre@exemple.fr', displayName: 'Moi' });
    const account = () => mailboxAccount(getMailboxRow(alias)!);
    expect(account()).toMatchObject({ login: 'moi@exemple.fr', password: 'abcdefgh' });
    editMailbox(mailboxId, { appPassword: 'ijklmnop' });
    expect(account().password).toBe('ijklmnop');
  });

  it('adresse par défaut : elle passe devant, pour cette personne seulement', () => {
    const alias = addAlias(mailboxId, { address: 'autre@exemple.fr', displayName: 'Moi' });
    const now = NOW.toISOString();
    db()
      .prepare(
        "INSERT OR IGNORE INTO users (id, name, email, password_hash, role, created_at, updated_at) VALUES (1, 'Moi', 'moi@exemple.fr', 'x', 'admin', ?, ?)",
      )
      .run(now, now);
    const first = (id: number) => mailboxesFor(leadId, { id, email: 'moi@exemple.fr' })[0]!.id;
    expect(first(1)).toBe(mailboxId);
    preferMailbox(1, alias);
    expect(first(1)).toBe(alias);
    expect(first(2)).toBe(mailboxId);
    deleteMailbox(alias);
    expect(first(1)).toBe(mailboxId);
  });
});

describe('messages reçus', () => {
  it('passe un message qui fait échouer l’outil, sans avaler une panne de base', async () => {
    const mailbox = getMailboxRow(mailboxId)!;
    await due();
    await sendDueEmails(NOW);
    const source = Buffer.from('From: client@studio.fr\r\nSubject: Re\r\n\r\nBonjour\r\n');
    const breakWith = (action: string) =>
      db().exec(
        `CREATE TEMP TRIGGER broken BEFORE UPDATE ON leads BEGIN SELECT RAISE(${action}, 'panne'); END;`,
      );
    breakWith('ABORT');
    try {
      const result = await handleMessage(mailbox, '1', 7, source);
      expect(result.problem).toContain('client@studio.fr');
    } finally {
      db().exec('DROP TRIGGER broken;');
    }
    // Rien n'a été appliqué à moitié
    expect(latestSequence(leadId)!.status).toBe('active');
    expect(db().prepare('SELECT kind FROM inbound_emails').all()).toEqual([{ kind: 'unreadable' }]);
    expect((await handleMessage(mailbox, '1', 8, source)).kind).toBe('reply');
  });

  it('distingue une panne de base d’une erreur du message', () => {
    const sqlite = (errcode: number) =>
      Object.assign(new Error('x'), { code: 'ERR_SQLITE_ERROR', errcode });
    expect(isDatabaseOutage(sqlite(5))).toBe(true);
    expect(isDatabaseOutage(sqlite(13))).toBe(true);
    expect(isDatabaseOutage(sqlite(1811))).toBe(false);
    expect(isDatabaseOutage(new RangeError('date'))).toBe(false);
  });
});

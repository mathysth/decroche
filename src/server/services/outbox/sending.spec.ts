/** Queue, approval, sending and reading on a real throwaway database; only SMTP is simulated */

import { eq } from 'drizzle-orm';
import { DrizzleQueryError } from 'drizzle-orm/errors';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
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
import {
  doNotContact,
  emailSequences,
  inboundEmails,
  leads,
  mailboxes,
  outgoingEmails,
  users,
} from '../../db/schema/index.js';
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
/** A business Tuesday, 10 am in Paris */
const NOW = new Date('2027-01-12T09:00:00.000Z');
vi.useFakeTimers({ toFake: ['Date'], now: NOW });
afterAll(() => vi.useRealTimers());
let leadId: number;
let mailboxId: number;

beforeEach(() => {
  for (const table of [inboundEmails, emailSequences, mailboxes, doNotContact, leads])
    db().delete(table).run();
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
  updateLead(leadId, { journey: 'email_first' });
  for (const kind of EMAIL_KINDS)
    saveGeneratedText(leadId, kind, { subject: 'Hello', body: 'Text', language: 'fr' });
});

const emails = () => sequenceEmails(latestSequence(leadId)!.id);
const queued = async () => {
  expect((await enqueueLeads([leadId])).done).toEqual([leadId]);
  return emails()[0]!;
};
/** E-mail approved and due */
const due = async () => {
  const email = await queued();
  expect((await approveEmails([email.id])).done).toEqual([email.id]);
  makeDue();
  return emails()[0]!;
};
const makeDue = () =>
  db()
    .update(outgoingEmails)
    .set({ scheduled_for: new Date(NOW.getTime() - 60_000).toISOString() })
    .where(eq(outgoingEmails.status, 'scheduled'))
    .run();

describe('simultaneous actions', () => {
  it('two queueings create only one sequence', async () => {
    const reports = await Promise.all([enqueueLeads([leadId]), enqueueLeads([leadId])]);
    expect(reports.flatMap((report) => report.done)).toEqual([leadId]);
    expect(reports.flatMap((report) => report.skipped)[0]?.reason).toContain('already queued');
    expect(() => insertSequence(leadId, true)).toThrow('already queued');
  });

  it('an approval doesn’t reactivate emails stopped in the meantime', async () => {
    const email = await queued();
    const approval = approveEmails([email.id]);
    stopSequenceById(email.sequence_id);
    expect((await approval).done).toEqual([]);
    expect(latestSequence(leadId)!.status).toBe('canceled');
    expect(emails()[0]!.status).toBe('canceled');
  });

  it('two approvals make only one', async () => {
    const email = await queued();
    const reports = await Promise.all([approveEmails([email.id]), approveEmails([email.id])]);
    expect(reports.flatMap((report) => report.done)).toEqual([email.id]);
  });

  it.each([
    ['stop', () => stopSequenceById(latestSequence(leadId)!.id)],
    ['pause', () => saveSendingSettings({ ...sendingSettings(), paused: true })],
    ['client clos', () => updateLead(leadId, { status: statusFor('do_not_contact') })],
    ['changed address', () => updateLead(leadId, { email: 'other@studio.fr' })],
  ])('nothing goes out after a change during preparation: %s', async (_, change) => {
    await due();
    const pass = sendDueEmails(NOW);
    change();
    await pass;
    expect(send).not.toHaveBeenCalled();
  });
});

describe('envoi', () => {
  it('sends once and schedules the follow-up', async () => {
    await due();
    await sendDueEmails(NOW);
    await sendDueEmails(NOW);
    expect(send).toHaveBeenCalledTimes(1);
    expect(emails().map((email) => email.status)).toEqual(['sent', 'scheduled']);
  });

  it('schedules nothing if the emails are stopped while one is going out', async () => {
    const email = await due();
    send.mockImplementationOnce(async () => {
      stopSequenceById(email.sequence_id);
      return { mode: 'sent', providerMessageId: '', sentAt: NOW.toISOString() };
    });
    await sendDueEmails(NOW);
    expect(emails().map(({ status }) => status)).toEqual(['sent']);
  });

  it('temporary refusal: tries again with the same Message-ID', async () => {
    await due();
    send.mockRejectedValueOnce(
      Object.assign(new Error('busy'), { responseCode: 421, command: 'MAIL FROM' }),
    );
    await sendDueEmails(NOW);
    expect(emails()[0]!.status).toBe('scheduled');
    makeDue();
    await sendDueEmails(NOW);
    const [first, second] = send.mock.calls.map(([email]) => email.messageId);
    expect(first).toBeTruthy();
    expect(second).toBe(first);
  });

  it('cut off mid-message: to be checked, never resent on its own', async () => {
    const email = await due();
    send.mockRejectedValueOnce(
      Object.assign(new Error('Connection closed'), { code: 'ECONNECTION', command: 'CONN' }),
    );
    await sendDueEmails(NOW);
    makeDue();
    await sendDueEmails(NOW);
    expect(send).toHaveBeenCalledTimes(1);
    expect(emails()[0]).toMatchObject({ status: 'failed' });
    expect(emails()[0]!.error).toContain('“Sent” folder');
    // It had arrived after all: the “stop” reply counts
    const source = `From: patron@studio.fr\r\nIn-Reply-To: ${emails()[0]!.message_id}\r\nSubject: Re: Bonjour\r\n\r\nstop\r\n`;
    const { kind } = await handleMessage(getMailboxRow(mailboxId)!, '1', 1, Buffer.from(source));
    expect(kind).toBe('unsubscribe');
    expect(getLeadRow(email.lead_id).status).toBe('do_not_contact');
  });

  it('a write error after sending doesn’t make it go out again', async () => {
    await due();
    db().$client.exec(
      "CREATE TEMP TRIGGER broken BEFORE INSERT ON outgoing_emails BEGIN SELECT RAISE(ABORT, 'panne'); END;",
    );
    try {
      await sendDueEmails(NOW);
    } finally {
      db().$client.exec('DROP TRIGGER broken;');
    }
    await sendDueEmails(NOW);
    expect(send).toHaveBeenCalledTimes(1);
    expect(emails().map((email) => email.status)).toEqual(['sent']);
    expect(latestSequence(leadId)!.status).toBe('stopped');
  });

  it('refuses to resume an old sequence when a new one is open', async () => {
    const email = await due();
    db().update(outgoingEmails).set({ status: 'sending' }).run();
    markInterruptedSends();
    expect(getSequenceRow(email.sequence_id)!.stop_reason).toBe('failed');
    insertSequence(leadId, false);
    expect(() => retryEmail(email.id)).toThrow('already queued');
    expect(() => updateSequence(email.sequence_id, { status: 'active' })).toThrow('already queued');
  });
});

describe('follow-ups turned on after a first email sent by hand', () => {
  const DAY = 86_400_000;
  const sentDaysAgo = (days: number) => {
    vi.setSystemTime(NOW.getTime() - days * DAY);
    recordEmailSent(leadId, 'email_after_call', 'Hello');
    vi.setSystemTime(NOW);
  };

  it('schedules follow-up 1, three days after the first', async () => {
    sentDaysAgo(0);
    await startFollowUps(leadId);
    const [email] = emails();
    expect(email).toMatchObject({ step: 'follow_up', status: 'scheduled', dry_run: 0 });
    expect(email!.scheduled_for!.slice(0, 10)).toBe('2027-01-15');
  });

  it('turned on late, they don’t all go out the same day', async () => {
    sentDaysAgo(40);
    await startFollowUps(leadId);
    makeDue();
    await sendDueEmails(NOW);
    expect(send).toHaveBeenCalledTimes(1);
    expect(emails()[1]!.step).toBe('follow_up_2');
    // Four days later, a Saturday: the following Monday
    expect(emails()[1]!.scheduled_for!.slice(0, 10)).toBe('2027-01-18');
  });

  it('turn off and back on', async () => {
    sentDaysAgo(0);
    await startFollowUps(leadId);
    stopSequenceById(latestSequence(leadId)!.id);
    expect(emails()[0]!.status).toBe('canceled');
    await startFollowUps(leadId);
    expect(emails()[0]!.status).toBe('scheduled');
    await expect(startFollowUps(leadId)).rejects.toThrow('already queued');
  });

  it('refused without a first email, or when they have replied', async () => {
    await expect(startFollowUps(leadId)).rejects.toThrow('no follow-up');
    sentDaysAgo(1);
    updateLead(leadId, { reply_at: NOW.toISOString() });
    await expect(startFollowUps(leadId)).rejects.toThrow('replied');
  });
});

describe('alias', () => {
  it('signs in like its mailbox and follows its password', () => {
    const alias = addAlias(mailboxId, { address: 'other@exemple.fr', displayName: 'Me' });
    const account = () => mailboxAccount(getMailboxRow(alias)!);
    expect(account()).toMatchObject({ login: 'moi@exemple.fr', password: 'abcdefgh' });
    editMailbox(mailboxId, { appPassword: 'ijklmnop' });
    expect(account().password).toBe('ijklmnop');
  });

  it('default address: it comes first, for this person only', () => {
    const alias = addAlias(mailboxId, { address: 'other@exemple.fr', displayName: 'Me' });
    const now = NOW.toISOString();
    db()
      .insert(users)
      .values({
        id: 1,
        name: 'Moi',
        email: 'moi@exemple.fr',
        password_hash: 'x',
        role: 'admin',
        created_at: now,
        updated_at: now,
      })
      .onConflictDoNothing()
      .run();
    const first = (id: number) => mailboxesFor(leadId, { id, email: 'moi@exemple.fr' })[0]!.id;
    expect(first(1)).toBe(mailboxId);
    preferMailbox(1, alias);
    expect(first(1)).toBe(alias);
    expect(first(2)).toBe(mailboxId);
    deleteMailbox(alias);
    expect(first(1)).toBe(mailboxId);
  });
});

describe('received messages', () => {
  it('skips a message that makes the tool fail, without swallowing a database failure', async () => {
    const mailbox = getMailboxRow(mailboxId)!;
    await due();
    await sendDueEmails(NOW);
    const source = Buffer.from('From: client@studio.fr\nSubject: Re\n\nHello\n');
    const breakWith = (action: string) =>
      db().$client.exec(
        `CREATE TEMP TRIGGER broken BEFORE UPDATE ON leads BEGIN SELECT RAISE(${action}, 'panne'); END;`,
      );
    breakWith('ABORT');
    try {
      const result = await handleMessage(mailbox, '1', 7, source);
      expect(result.problem).toContain('client@studio.fr');
    } finally {
      db().$client.exec('DROP TRIGGER broken;');
    }
    // Nothing was half applied
    expect(latestSequence(leadId)!.status).toBe('active');
    expect(db().select({ kind: inboundEmails.kind }).from(inboundEmails).all()).toEqual([
      { kind: 'unreadable' },
    ]);
    expect((await handleMessage(mailbox, '1', 8, source)).kind).toBe('reply');
  });

  it('tells a database failure apart from an error in the message', () => {
    const sqlite = (errcode: number) =>
      Object.assign(new Error('x'), { code: 'ERR_SQLITE_ERROR', errcode });
    expect(isDatabaseOutage(sqlite(5))).toBe(true);
    expect(isDatabaseOutage(sqlite(13))).toBe(true);
    expect(isDatabaseOutage(sqlite(1811))).toBe(false);
    const query = (errcode: number) => new DrizzleQueryError('select 1', [], sqlite(errcode));
    expect(isDatabaseOutage(query(5))).toBe(true);
    expect(isDatabaseOutage(query(1811))).toBe(false);
    expect(isDatabaseOutage(new RangeError('date'))).toBe(false);
  });
});

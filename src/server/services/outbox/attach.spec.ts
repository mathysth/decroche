/** Manually attaching a received message to a client, and undoing it */

import { beforeEach, expect, it } from 'vitest';

import { db, nowIso } from '../../db/index.js';
import {
  getEvents,
  getLeadRow,
  insertLead,
  leadEmails,
  leadsByEmail,
  updateLead,
} from '../../db/leads.js';
import { inboundEmails, leadEvents, leads, mailboxes } from '../../db/schema/index.js';
import { attachReceived, detachReceived, leadByMessageId, type ReceivedMail } from './attach.js';
import { inboundSeen } from './store.js';

const mail = (over: Partial<ReceivedMail> = {}): ReceivedMail => ({
  mailboxId: 1,
  uidValidity: '7',
  uid: 12,
  messageId: '<a@alma.example>',
  from: 'lea@alma.example',
  subject: 'Question',
  text: 'Hello,\nare you free on Thursday?\n\nOn March 3, Me wrote:\n> Hello',
  at: '2027-03-04T09:00:00.000Z',
  ...over,
});
const newLead = (email: string | null) =>
  insertLead({
    name: 'Alma',
    website: null,
    email,
    phone: null,
    city: null,
    notes: null,
    source: 'manual',
  });

beforeEach(() => {
  for (const table of [inboundEmails, leadEvents, leads, mailboxes]) db().delete(table).run();
  const now = nowIso();
  db()
    .insert(mailboxes)
    .values({
      id: 1,
      provider: 'google',
      address: 'moi@exemple.fr',
      display_name: 'Moi',
      password_enc: 'x',
      password_updated_at: now,
      daily_cap: 20,
      active: 1,
      started_at: now,
      created_at: now,
      updated_at: now,
    })
    .run();
});

it('puts the message in the conversation and the address on the record', () => {
  const lead = newLead('contact@alma.example');
  const { addedEmail } = attachReceived(lead, mail(), 'lea@alma.example');

  expect(addedEmail).toBe('lea@alma.example');
  expect(leadEmails(getLeadRow(lead))).toEqual(['contact@alma.example', 'lea@alma.example']);
  expect(leadsByEmail().get('lea@alma.example')).toBe(lead);
  expect(getEvents(lead)[0]).toMatchObject({
    kind: 'email_reply',
    detail: 'Hello,\nare you free on Thursday?',
    at: '2027-03-04T09:00:00.000Z',
  });
  // Mailbox checking will not count it a second time, and it creates nothing to do
  expect(inboundSeen(1, '7', 12)).toBe(true);
  expect(getLeadRow(lead).reply_at).toBeNull();
});

it('keeps the message without the address of a “no-reply”', () => {
  const lead = newLead(null);
  expect(attachReceived(lead, mail(), null).addedEmail).toBeNull();
  expect(leadEmails(getLeadRow(lead))).toEqual([]);
  expect(leadByMessageId(['<a@alma.example>', '<b@x>'])).toEqual(
    new Map([['<a@alma.example>', lead]]),
  );
});

it('doesn’t link the same message twice', () => {
  const lead = newLead(null);
  attachReceived(lead, mail(), null);
  expect(() => attachReceived(newLead(null), mail(), null)).toThrow('already linked');
});

it('no longer waits for a reply from them', () => {
  const lead = newLead('lea@alma.example');
  updateLead(lead, { awaiting_since: '2027-03-01T09:00:00.000Z' });
  attachReceived(lead, mail(), 'lea@alma.example');
  expect(getLeadRow(lead).awaiting_since).toBeNull();
});

it('undoes everything the action added, and nothing else', () => {
  const lead = newLead('contact@alma.example');
  const attached = attachReceived(lead, mail(), 'lea@alma.example');
  detachReceived(lead, mail(), attached);

  expect(leadEmails(getLeadRow(lead))).toEqual(['contact@alma.example']);
  expect(getEvents(lead)).toEqual([]);
  expect(leadByMessageId(['<a@alma.example>']).size).toBe(0);
});

/** Rattacher à la main un message reçu à un client, et revenir en arrière */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { beforeEach, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-attach-'));
});

import { db, nowIso } from '../../db/index.js';
import {
  getEvents,
  getLeadRow,
  insertLead,
  leadEmails,
  leadsByEmail,
  updateLead,
} from '../../db/leads.js';
import { attachReceived, detachReceived, leadByMessageId, type ReceivedMail } from './attach.js';
import { inboundSeen } from './store.js';

const mail = (over: Partial<ReceivedMail> = {}): ReceivedMail => ({
  mailboxId: 1,
  uidValidity: '7',
  uid: 12,
  messageId: '<a@alma.example>',
  from: 'lea@alma.example',
  subject: 'Question',
  text: 'Bonjour,\nvous êtes libres jeudi ?\n\nLe 3 mars, Moi a écrit :\n> Bonjour',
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
  db().exec(
    'DELETE FROM inbound_emails; DELETE FROM lead_events; DELETE FROM leads; DELETE FROM mailboxes;',
  );
  db()
    .prepare(
      `INSERT INTO mailboxes (id, provider, address, display_name, password_enc, password_updated_at, daily_cap, active,
         started_at, created_at, updated_at)
       VALUES (1, 'google', 'moi@exemple.fr', 'Moi', 'x', ?, 20, 1, ?, ?, ?)`,
    )
    .run(nowIso(), nowIso(), nowIso(), nowIso());
});

it('met le message dans la conversation et l’adresse sur la fiche', () => {
  const lead = newLead('contact@alma.example');
  const { addedEmail } = attachReceived(lead, mail(), 'lea@alma.example');

  expect(addedEmail).toBe('lea@alma.example');
  expect(leadEmails(getLeadRow(lead))).toEqual(['contact@alma.example', 'lea@alma.example']);
  expect(leadsByEmail().get('lea@alma.example')).toBe(lead);
  expect(getEvents(lead)[0]).toMatchObject({
    kind: 'email_reply',
    detail: 'Bonjour,\nvous êtes libres jeudi ?',
    at: '2027-03-04T09:00:00.000Z',
  });
  // La relève ne le comptera pas une deuxième fois, et il ne crée rien à faire
  expect(inboundSeen(1, '7', 12)).toBe(true);
  expect(getLeadRow(lead).reply_at).toBeNull();
});

it('retient le message sans l’adresse d’un « no-reply »', () => {
  const lead = newLead(null);
  expect(attachReceived(lead, mail(), null).addedEmail).toBeNull();
  expect(leadEmails(getLeadRow(lead))).toEqual([]);
  expect(leadByMessageId(['<a@alma.example>', '<b@x>'])).toEqual(
    new Map([['<a@alma.example>', lead]]),
  );
});

it('ne rattache pas deux fois le même message', () => {
  const lead = newLead(null);
  attachReceived(lead, mail(), null);
  expect(() => attachReceived(newLead(null), mail(), null)).toThrow('déjà rattaché');
});

it('n’attend plus de réponse de sa part', () => {
  const lead = newLead('lea@alma.example');
  updateLead(lead, { awaiting_since: '2027-03-01T09:00:00.000Z' });
  attachReceived(lead, mail(), 'lea@alma.example');
  expect(getLeadRow(lead).awaiting_since).toBeNull();
});

it('annule tout ce que le geste a ajouté, et rien d’autre', () => {
  const lead = newLead('contact@alma.example');
  const attached = attachReceived(lead, mail(), 'lea@alma.example');
  detachReceived(lead, mail(), attached);

  expect(leadEmails(getLeadRow(lead))).toEqual(['contact@alma.example']);
  expect(getEvents(lead)).toEqual([]);
  expect(leadByMessageId(['<a@alma.example>']).size).toBe(0);
});

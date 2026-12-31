import { expect, it } from 'vitest';

import { DEFAULT_SENDING_SETTINGS, type OutboxResponse } from '../../../shared/outbox';
import { sendingState } from './state';

const state = (response: OutboxResponse, admin = true) =>
  sendingState(response, admin, () => 'demain à 9 h');
const outbox = (changes: {
  settings?: Partial<OutboxResponse['settings']>;
  mailboxes?: { active: boolean }[];
  scheduled?: { dryRun: boolean; leadName: string; scheduledFor: string }[];
  encryptionReady?: boolean;
}) =>
  ({
    encryptionReady: true,
    mailboxes: [{ active: true }],
    scheduled: [],
    pending: [],
    recent: [],
    ...changes,
    settings: { ...DEFAULT_SENDING_SETTINGS, dryRun: false, ...changes.settings },
  }) as unknown as OutboxResponse;
const scheduled = [
  { dryRun: false, leadName: 'Péniche Alma', scheduledFor: '2026-12-28T08:00:00.000Z' },
];

it('dit d’abord ce qui empêche tout envoi', () => {
  const noKey = state(outbox({ encryptionReady: false, mailboxes: [] }));
  expect(noKey).toMatchObject({ title: 'Rien ne part encore', ready: false });
  expect(noKey.fix?.to).toBe('/settings/mailboxes');

  const noBox = outbox({ mailboxes: [] });
  expect(state(noBox).fix?.to).toBe('/settings/mailboxes/new');
  expect(state(noBox, false).fix).toBeUndefined();

  const allPaused = state(outbox({ mailboxes: [{ active: false }] }));
  expect(allPaused).toMatchObject({ title: 'Rien ne part', ready: false });
});

it('laisse valider pendant une pause ou un essai', () => {
  const paused = state(outbox({ settings: { paused: true, dryRun: true } }));
  expect(paused).toMatchObject({ title: 'C’est en pause', ready: true });
  const trial = state(outbox({ settings: { dryRun: true } }));
  expect(trial).toMatchObject({ title: 'Mode essai', ready: true });
});

it('prévient qu’un e-mail validé avant le mode essai partira', () => {
  const { text } = state(outbox({ settings: { dryRun: true }, scheduled }));
  expect(text).toContain('sauf 1 e-mail validé avant');
});

it('annonce le prochain départ', () => {
  expect(state(outbox({ scheduled }))).toMatchObject({
    title: 'Ça part tout seul',
    text: 'Prochain départ demain à 9 h, pour Péniche Alma.',
  });
});

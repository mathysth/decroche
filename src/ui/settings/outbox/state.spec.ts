import { expect, it } from 'vitest';

import { DEFAULT_SENDING_SETTINGS, type OutboxResponse } from '../../../shared/outbox';
import { sendingState } from './state';

const state = (response: OutboxResponse, admin = true) =>
  sendingState(response, admin, () => 'tomorrow at 9 am');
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

it('says first what stops all sending', () => {
  const noKey = state(outbox({ encryptionReady: false, mailboxes: [] }));
  expect(noKey).toMatchObject({ title: 'Nothing is going out yet', ready: false });
  expect(noKey.fix?.to).toBe('/settings/mailboxes');

  const noBox = outbox({ mailboxes: [] });
  expect(state(noBox).fix?.to).toBe('/settings/mailboxes/new');
  expect(state(noBox, false).fix).toBeUndefined();

  const allPaused = state(outbox({ mailboxes: [{ active: false }] }));
  expect(allPaused).toMatchObject({ title: 'Nothing is going out', ready: false });
});

it('lets you approve during a pause or a test', () => {
  const paused = state(outbox({ settings: { paused: true, dryRun: true } }));
  expect(paused).toMatchObject({ title: 'Paused', ready: true });
  const trial = state(outbox({ settings: { dryRun: true } }));
  expect(trial).toMatchObject({ title: 'Mode essai', ready: true });
});

it('warns that an email approved before test mode will go out', () => {
  const { text } = state(outbox({ settings: { dryRun: true }, scheduled }));
  expect(text).toContain('except for 1 email you approved before');
});

it('announces the next one to go out', () => {
  expect(state(outbox({ scheduled }))).toMatchObject({
    title: 'Emails go out on their own',
    text: 'The next one goes out tomorrow at 9 am, to Péniche Alma.',
  });
});

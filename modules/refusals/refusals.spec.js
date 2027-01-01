import { expect, it } from 'vitest';

import {
  callsToRead,
  EVERYTHING,
  filtersOf,
  isEverything,
  isToRead,
  isWorking,
  mainVoice,
  matching,
  onePerClient,
  queryOf,
  sameFilters,
  toRecontact,
  voicesOf,
} from './refusals.js';

const NOW = Date.parse('2026-12-31T12:00:00Z');
const daysAgo = (days) => new Date(NOW - days * 86_400_000).toISOString();
let id = 0;
const said = (clientId, reasonIds, days = 1, client = {}) => ({
  id: (id += 1),
  clientId,
  reasonIds,
  refusedAt: daysAgo(days),
  client: { id: clientId, city: 'Lyon', activity: 'studio', ...client },
});
const REASONS = [
  { id: 1, slug: 'price' },
  { id: 2, slug: 'bad_timing' },
  { id: 3, slug: 'other' },
];
const ALL = filtersOf({ period: 'all' });

it('keeps the filters in the address, without what is set by default', () => {
  const filters = filtersOf({ period: '30d', city: 'Saint-Étienne', reason: '4' });
  expect(queryOf(filters)).toBe('?period=30d&city=Saint-%C3%89tienne&reason=4');
  expect(queryOf(filtersOf({}))).toBe('?');
  expect(filtersOf({ period: '12d', reason: 'x' })).toEqual({
    period: '90d',
    activity: null,
    city: null,
    reasonId: null,
  });
  expect(isEverything(EVERYTHING)).toBe(true);
  expect(sameFilters({ ...EVERYTHING, city: 'lyon' }, { ...EVERYTHING, city: 'Lyon' })).toBe(true);
});

it('filters by period, city, kind of client and reason', () => {
  const rows = [said(1, [1]), said(2, [2], 40, { city: 'Paris' }), said(3, [1], 200)];
  const found = (filters) =>
    matching(rows, { ...ALL, ...filters }, NOW).map(({ clientId }) => clientId);
  expect(found({ period: '30d' })).toEqual([1]);
  expect(found({ period: '90d' })).toEqual([1, 2]);
  expect(found({ city: 'paris' })).toEqual([2]);
  expect(found({ activity: 'salle' })).toEqual([]);
  expect(found({ reasonId: 1 })).toEqual([1, 3]);
});

it('counts clients, not refusals, and sets “Other” apart', () => {
  const rows = [said(1, [1]), said(1, [1], 5), said(2, [1, 2]), said(3, [3]), said(4, [])];
  expect(onePerClient(rows)).toHaveLength(4);
  const { voices, people, vague } = voicesOf(REASONS, rows, ALL, NOW);
  expect(voices.map(({ reason, rows: heard }) => [reason.id, heard.length])).toEqual([
    [1, 2],
    [2, 1],
  ]);
  expect(people).toBe(4);
  expect(vague.map(({ clientId }) => clientId)).toEqual([3, 4]);
  expect(mainVoice(voices).reason.id).toBe(1);
});

it('puts nobody ahead on a tie, nor for a single client', () => {
  const main = (rows) => mainVoice(voicesOf(REASONS, rows, ALL, NOW).voices);
  expect(main([said(1, [1])])).toBeNull();
  expect(main([said(1, [1, 2]), said(2, [1, 2])])).toBeNull();
});

it('compares with the days before only when there are any', () => {
  const trendOf = (rows) => voicesOf(REASONS, rows, ALL, NOW).voices[0].trend;
  expect(trendOf([said(1, [1])])).toBeNull();
  expect(trendOf([said(1, [1]), said(2, [1]), said(3, [1], 120)])).toEqual({
    days: 90,
    recent: 2,
    before: 1,
  });
});

it('suggests the ones from before the answer, except those already written to or no longer contacted', () => {
  const rows = [
    said(1, [1], 9),
    said(2, [1], 9),
    said(3, [1], 9),
    said(4, [1], 1),
    said(5, [2], 9),
  ];
  const reason = { id: 1, solutionAvailable: true, solutionAt: daysAgo(3) };
  const mails = [
    { reasonId: 1, clientId: 1, sentAt: null, subject: 'Ready' },
    { reasonId: 1, clientId: 2, sentAt: daysAgo(1) },
  ];
  const found = toRecontact(reason, rows, mails, new Set([1, 2, 4, 5]));
  expect(found.map(({ clientId, draft }) => [clientId, draft?.subject])).toEqual([[1, 'Ready']]);
  expect(toRecontact({ ...reason, solutionAvailable: false }, rows, [], new Set([1]))).toEqual([]);
});

it('knows what the AI still has to read', () => {
  const startedAt = new Date(NOW).toISOString();
  expect(isWorking({ startedAt }, NOW + 60_000)).toBe(true);
  expect(isWorking({ startedAt }, NOW + 11 * 60_000)).toBe(false);
  expect(isToRead({ failure: 'Over budget' })).toBe(true);
  expect(isToRead({ readAt: startedAt })).toBe(false);
  expect(isToRead({ edited: true })).toBe(false);
  const calls = [
    { id: 1, note: 'Too expensive', aiMayRead: true },
    { id: 2, note: 'Private', aiMayRead: false },
    { id: 3, note: ' ', aiMayRead: true },
    { id: 4, note: 'Already has a tool', aiMayRead: true },
  ];
  expect(callsToRead(calls, [{ callId: 4, removed: true }]).map(({ id: call }) => call)).toEqual([
    1,
  ]);
});

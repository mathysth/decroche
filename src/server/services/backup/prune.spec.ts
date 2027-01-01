import { expect, it } from 'vitest';

import { backupsToPrune, hasAutomaticBackup } from './prune.js';

it('keeps the most recent backups', () => {
  const names = Array.from(
    { length: 16 },
    (_, i) => `decroche-2026-12-${String(i + 1).padStart(2, '0')}T00-00-00-000Z-auto.sqlite`,
  );
  expect(backupsToPrune([...names, 'autre.txt'])).toEqual([names[0], names[1]]);
  expect(backupsToPrune(names.slice(0, 3))).toEqual([]);
});

it('counts each kind separately: manual backups don’t erase the history', () => {
  const name = (hour: number, label: string) =>
    `decroche-2026-12-28T${String(hour).padStart(2, '0')}-00-00-000Z-${label}.sqlite`;
  const manual = Array.from({ length: 16 }, (_, i) => name(i + 1, 'manuelle'));
  const others = [name(0, 'auto'), name(0, 'avant-restauration')];
  expect(backupsToPrune([...manual, ...others])).toEqual([manual[0], manual[1]]);
});

it('recognises today’s automatic backup, and only that one', () => {
  const now = new Date('2026-12-28T18:00:00.000Z');
  const name = (day: string, label: string) => `decroche-${day}T08-00-00-000Z-${label}.sqlite`;
  expect(hasAutomaticBackup([name('2026-12-28', 'auto')], now)).toBe(true);
  expect(
    hasAutomaticBackup([name('2026-12-27', 'auto'), name('2026-12-28', 'manuelle')], now),
  ).toBe(false);
});

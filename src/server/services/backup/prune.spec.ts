import { expect, it } from 'vitest';

import { backupsToPrune, hasAutomaticBackup } from './prune.js';

it('garde les sauvegardes les plus récentes', () => {
  const names = Array.from(
    { length: 16 },
    (_, i) => `decroche-2026-12-${String(i + 1).padStart(2, '0')}T00-00-00-000Z-auto.sqlite`,
  );
  expect(backupsToPrune([...names, 'autre.txt'])).toEqual([names[0], names[1]]);
  expect(backupsToPrune(names.slice(0, 3))).toEqual([]);
});

it('compte chaque sorte à part : des sauvegardes manuelles n’effacent pas l’historique', () => {
  const name = (hour: number, label: string) =>
    `decroche-2026-12-28T${String(hour).padStart(2, '0')}-00-00-000Z-${label}.sqlite`;
  const manual = Array.from({ length: 16 }, (_, i) => name(i + 1, 'manuelle'));
  const others = [name(0, 'auto'), name(0, 'avant-restauration')];
  expect(backupsToPrune([...manual, ...others])).toEqual([manual[0], manual[1]]);
});

it('reconnaît la sauvegarde automatique du jour, et elle seule', () => {
  const now = new Date('2026-12-28T18:00:00.000Z');
  const name = (day: string, label: string) => `decroche-${day}T08-00-00-000Z-${label}.sqlite`;
  expect(hasAutomaticBackup([name('2026-12-28', 'auto')], now)).toBe(true);
  expect(
    hasAutomaticBackup([name('2026-12-27', 'auto'), name('2026-12-28', 'manuelle')], now),
  ).toBe(false);
});

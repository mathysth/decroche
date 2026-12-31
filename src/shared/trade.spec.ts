import { afterEach, describe, expect, it } from 'vitest';

import {
  cleanFieldValue,
  kindLabel,
  leadKinds,
  NO_TRADE,
  provideTrade,
  recordFieldText,
  searchExamples,
  searchFit,
  tradeProblem,
  usualKind,
  type LeadKind,
  type RecordField,
} from './trade.js';

const kind = (id: string, usual = false): LeadKind => ({
  id,
  label: id,
  plural: `${id}s`,
  about: id,
  usual,
});
const field = (more: Partial<RecordField>): RecordField => ({
  key: 'seats',
  label: 'Couverts',
  type: 'number',
  ...more,
});

afterEach(() => provideTrade(() => NO_TRADE));

describe('métier', () => {
  it('garde un type, un critère et des exemples sans aucun module', () => {
    expect(leadKinds()).toHaveLength(1);
    expect(searchFit().label).toBeTruthy();
    expect(searchExamples().length).toBeGreaterThan(0);
  });

  it('suit les modules dès qu’ils changent', () => {
    provideTrade(() => ({
      ...NO_TRADE,
      kinds: [kind('garage'), kind('bar', true)],
      examples: ['Des bars à Lyon'],
    }));
    expect(leadKinds()).toHaveLength(2);
    expect(usualKind().id).toBe('bar');
    expect(searchExamples()).toEqual(['Des bars à Lyon']);
  });

  it('laisse chercher autre chose à côté des types écrits dans les réglages', () => {
    const own = { ...kind('my-garage'), own: true };
    provideTrade(() => ({ ...NO_TRADE, kinds: [own] }));
    expect(leadKinds().map(({ id }) => id)).toEqual(['my-garage', 'business']);
    expect(usualKind().id).toBe('business');
    provideTrade(() => ({ ...NO_TRADE, kinds: [own, kind('bar')] }));
    expect(leadKinds().map(({ id }) => id)).toEqual(['my-garage', 'bar']);
  });

  it('nomme encore un type supprimé', () => {
    expect(kindLabel('my-body-shop')).toBe('body shop');
  });
});

describe('champs de la fiche', () => {
  it('n’accepte que le type attendu', () => {
    expect(cleanFieldValue(field({}), 40)).toBe(40);
    expect(cleanFieldValue(field({}), '40')).toBeNull();
    expect(cleanFieldValue(field({}), Number.NaN)).toBeNull();
    expect(cleanFieldValue(field({ type: 'text' }), '  bar  ')).toBe('bar');
    expect(cleanFieldValue(field({ type: 'text' }), '   ')).toBeNull();
    const choice = field({ type: 'choice', choices: ['midi', 'soir'] });
    expect(cleanFieldValue(choice, 'soir')).toBe('soir');
    expect(cleanFieldValue(choice, 'nuit')).toBeNull();
  });

  it('écrit la valeur avec son unité, et rien quand on ne sait pas', () => {
    expect(recordFieldText(field({ unit: 'couverts' }), 40)).toBe('40 couverts');
    expect(recordFieldText(field({}), 0)).toBe('0');
    expect(recordFieldText(field({}), null)).toBe('');
  });
});

describe('tradeProblem', () => {
  const check = (kinds: LeadKind[], fields: RecordField[]) =>
    tradeProblem({ kinds, recordFields: [{ moduleId: 'm', name: 'M', fields }] });

  it('laisse passer un manifeste bien écrit', () => {
    expect(check([kind('garage')], [field({})])).toBeNull();
  });

  it('refuse un type réservé, une clé mal écrite et un choix vide', () => {
    expect(check([kind('other')], [])).toContain('réservé');
    expect(check([], [field({ key: 'a-b' })])).toContain('a-b');
    expect(check([], [field({ type: 'choice' })])).toContain('aucun choix');
  });
});

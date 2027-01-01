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
  label: 'Seats',
  type: 'number',
  ...more,
});

afterEach(() => provideTrade(() => NO_TRADE));

describe('trade', () => {
  it('keeps a kind, a criterion and examples without any module', () => {
    expect(leadKinds()).toHaveLength(1);
    expect(searchFit().label).toBeTruthy();
    expect(searchExamples().length).toBeGreaterThan(0);
  });

  it('follows the modules as soon as they change', () => {
    provideTrade(() => ({
      ...NO_TRADE,
      kinds: [kind('garage'), kind('bar', true)],
      examples: ['Bars in Lyon'],
    }));
    expect(leadKinds()).toHaveLength(2);
    expect(usualKind().id).toBe('bar');
    expect(searchExamples()).toEqual(['Bars in Lyon']);
  });

  it('lets you search for something else besides the kinds written in the settings', () => {
    const own = { ...kind('my-garage'), own: true };
    provideTrade(() => ({ ...NO_TRADE, kinds: [own] }));
    expect(leadKinds().map(({ id }) => id)).toEqual(['my-garage', 'business']);
    expect(usualKind().id).toBe('business');
    provideTrade(() => ({ ...NO_TRADE, kinds: [own, kind('bar')] }));
    expect(leadKinds().map(({ id }) => id)).toEqual(['my-garage', 'bar']);
  });

  it('still names a deleted kind', () => {
    expect(kindLabel('my-body-shop')).toBe('body shop');
  });
});

describe('record fields', () => {
  it('accepts only the expected type', () => {
    expect(cleanFieldValue(field({}), 40)).toBe(40);
    expect(cleanFieldValue(field({}), '40')).toBeNull();
    expect(cleanFieldValue(field({}), Number.NaN)).toBeNull();
    expect(cleanFieldValue(field({ type: 'text' }), '  bar  ')).toBe('bar');
    expect(cleanFieldValue(field({ type: 'text' }), '   ')).toBeNull();
    const choice = field({ type: 'choice', choices: ['midi', 'soir'] });
    expect(cleanFieldValue(choice, 'soir')).toBe('soir');
    expect(cleanFieldValue(choice, 'nuit')).toBeNull();
  });

  it('writes the value with its unit, and nothing when unknown', () => {
    expect(recordFieldText(field({ unit: 'couverts' }), 40)).toBe('40 couverts');
    expect(recordFieldText(field({}), 0)).toBe('0');
    expect(recordFieldText(field({}), null)).toBe('');
  });
});

describe('tradeProblem', () => {
  const check = (kinds: LeadKind[], fields: RecordField[]) =>
    tradeProblem({ kinds, recordFields: [{ moduleId: 'm', name: 'M', fields }] });

  it('lets a well-written manifest through', () => {
    expect(check([kind('garage')], [field({})])).toBeNull();
  });

  it('refuses a reserved kind, a badly written key and an empty choice', () => {
    expect(check([kind('other')], [])).toContain('reserved');
    expect(check([], [field({ key: 'a-b' })])).toContain('a-b');
    expect(check([], [field({ type: 'choice' })])).toContain('no choices');
  });
});

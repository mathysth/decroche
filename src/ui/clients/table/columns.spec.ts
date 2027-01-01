import { describe, expect, it } from 'vitest';

import '../../../testing/trade';

import type { Product } from '../../../shared/sales';
import { EMPTY_FILTERS } from '../../../shared/views';
import { lead } from '../../lead-fixture';
import {
  allColumns,
  askedColumns,
  choose,
  fieldValue,
  filterByField,
  isShown,
  readChoices,
  shownColumns,
} from './columns';

const product = (id: number, name: string, fields: Product['fields']): Product => ({
  id,
  name,
  fields,
  description: null,
  priceMinCents: null,
  priceMaxCents: null,
  billing: 'once',
  archived: false,
});
const site = product(2, 'Site web', [
  { id: 'site-link', label: 'Link', type: 'link' },
  { id: 'site-access', label: 'Access', type: 'text' },
]);
const film = product(3, 'Film', [{ id: 'film-link', label: 'Link', type: 'link' }]);
const PRODUCTS = [site, film];
const ALL = allColumns(PRODUCTS, true);
const link = ALL.find(({ key }) => key === 'field/site-link')!;
const shownKeys = (choices = {}, asked: string[] = []) =>
  shownColumns(ALL, choices, asked).map(({ key }) => key);

describe('columns of the client table', () => {
  it('shows the fields of the searched product right after the step', () => {
    expect(shownKeys().some((key) => key.startsWith('field/'))).toBe(false);
    const byProduct = askedColumns({ products: [2], productFields: [] }, PRODUCTS);
    expect(shownKeys({}, byProduct).slice(0, 5)).toEqual([
      'name',
      'step',
      'link',
      'field/site-link',
      'field/site-access',
    ]);
    // “Without site link” also applies to the product
    expect(askedColumns({ products: [], productFields: ['3/film-link/empty'] }, PRODUCTS)).toEqual([
      'field/film-link',
    ]);
  });

  it('keeps a choice, even when its product no longer exists', () => {
    const choices = choose(link, true, {}, []);
    expect(choices).toEqual({ 'field/site-link': true });
    expect(shownColumns(allColumns([film], true), choices, []).map(({ key }) => key)).toEqual(
      shownKeys(),
    );
    expect(readChoices(JSON.stringify(choices))).toEqual(choices);
    expect(readChoices('{damaged')).toEqual({});
    expect(readChoices(null)).toEqual({});
  });

  it('hides a column that was shown on its own, and forgets it when it’s put back', () => {
    const asked = ['field/site-link'];
    const hidden = choose(link, false, {}, asked);
    expect(isShown(link, hidden, asked)).toBe(false);
    expect(choose(link, true, hidden, asked)).toEqual({});
  });

  it('says which product a field comes from when two have the same name', () => {
    const labels = shownColumns(ALL, { 'field/site-link': true, 'field/film-link': true }, [])
      .filter(({ filling }) => filling)
      .map(({ label }) => label.replace(/\s/g, ' '));
    expect(labels).toEqual(['Website: Link', 'Film: Link']);
    expect(shownColumns(ALL, { 'field/site-link': true }, [])[3]!.label).toBe('Link');
  });

  it('tells apart a filled field, one to fill in, and a product that isn’t being sold', () => {
    const { filling } = link;
    const plan = (values?: Record<string, string>) =>
      lead({ salesPlan: { productIds: [2], values } });
    expect(fieldValue(plan({ 'site-link': 'https://alma.fr' }), filling!)).toBe('https://alma.fr');
    expect(fieldValue(plan(), filling!)).toBe('');
    expect(fieldValue(lead(), filling!)).toBeNull();
    expect(fieldValue(lead({ salesPlan: { productIds: [3] } }), filling!)).toBeNull();
  });

  it('filters from the header: filled or to fill in, never both', () => {
    const empty = filterByField({ ...EMPTY_FILTERS, products: [2, 3] }, link.filling!, false);
    expect(empty).toEqual({ products: [3], productFields: ['2/site-link/empty'] });
    const filled = filterByField(empty, link.filling!, true);
    expect(filled.productFields).toEqual(['2/site-link/filled']);
    expect(filterByField(filled, link.filling!, true).productFields).toEqual([]);
  });
});

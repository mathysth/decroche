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
  { id: 'site-link', label: 'Lien', type: 'link' },
  { id: 'site-access', label: 'Accès', type: 'text' },
]);
const film = product(3, 'Film', [{ id: 'film-link', label: 'Lien', type: 'link' }]);
const PRODUCTS = [site, film];
const ALL = allColumns(PRODUCTS, true);
const link = ALL.find(({ key }) => key === 'field/site-link')!;
const shownKeys = (choices = {}, asked: string[] = []) =>
  shownColumns(ALL, choices, asked).map(({ key }) => key);

describe('colonnes du tableau des clients', () => {
  it('montre les champs du produit cherché juste après l’étape', () => {
    expect(shownKeys().some((key) => key.startsWith('field/'))).toBe(false);
    const byProduct = askedColumns({ products: [2], productFields: [] }, PRODUCTS);
    expect(shownKeys({}, byProduct).slice(0, 5)).toEqual([
      'name',
      'step',
      'field/site-link',
      'field/site-access',
      'next',
    ]);
    // « Sans lien du site » porte aussi sur le produit
    expect(askedColumns({ products: [], productFields: ['3/film-link/empty'] }, PRODUCTS)).toEqual([
      'field/film-link',
    ]);
  });

  it('garde un choix, même quand son produit n’existe plus', () => {
    const choices = choose(link, true, {}, []);
    expect(choices).toEqual({ 'field/site-link': true });
    expect(shownColumns(allColumns([film], true), choices, []).map(({ key }) => key)).toEqual(
      shownKeys(),
    );
    expect(readChoices(JSON.stringify(choices))).toEqual(choices);
    expect(readChoices('{abîmé')).toEqual({});
    expect(readChoices(null)).toEqual({});
  });

  it('cache une colonne montrée toute seule, et l’oublie quand on la remet', () => {
    const asked = ['field/site-link'];
    const hidden = choose(link, false, {}, asked);
    expect(isShown(link, hidden, asked)).toBe(false);
    expect(choose(link, true, hidden, asked)).toEqual({});
  });

  it('dit de quel produit vient un champ quand deux ont le même nom', () => {
    const labels = shownColumns(ALL, { 'field/site-link': true, 'field/film-link': true }, [])
      .filter(({ filling }) => filling)
      .map(({ label }) => label.replace(/\s/g, ' '));
    expect(labels).toEqual(['Site web : Lien', 'Film : Lien']);
    expect(shownColumns(ALL, { 'field/site-link': true }, [])[2]!.label).toBe('Lien');
  });

  it('distingue un champ rempli, à remplir, et un produit qu’on ne vend pas', () => {
    const { filling } = link;
    const plan = (values?: Record<string, string>) =>
      lead({ salesPlan: { productIds: [2], values } });
    expect(fieldValue(plan({ 'site-link': 'https://alma.fr' }), filling!)).toBe('https://alma.fr');
    expect(fieldValue(plan(), filling!)).toBe('');
    expect(fieldValue(lead(), filling!)).toBeNull();
    expect(fieldValue(lead({ salesPlan: { productIds: [3] } }), filling!)).toBeNull();
  });

  it('filtre depuis l’en-tête : rempli ou à remplir, jamais les deux', () => {
    const empty = filterByField({ ...EMPTY_FILTERS, products: [2, 3] }, link.filling!, false);
    expect(empty).toEqual({ products: [3], productFields: ['2/site-link/empty'] });
    const filled = filterByField(empty, link.filling!, true);
    expect(filled.productFields).toEqual(['2/site-link/filled']);
    expect(filterByField(filled, link.filling!, true).productFields).toEqual([]);
  });
});

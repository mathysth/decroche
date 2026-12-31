import { describe, expect, it } from 'vitest';

import {
  mergeDefinition,
  newId,
  typesFor,
  type CustomField,
  type Definition,
} from './definition.js';
import { readWanted, writeWanted } from './entries.js';

const title: CustomField = {
  id: 'title',
  type: 'text',
  label: 'Nom',
  required: true,
  listed: true,
};
const state: CustomField = {
  id: 'fstate000',
  type: 'choice',
  label: 'État',
  choices: [
    { id: 'cplanned0', label: 'Prévu', color: 0 },
    { id: 'cdone0000', label: 'Terminé', color: 2 },
  ],
};
const amount: CustomField = { id: 'famount00', type: 'amount', label: 'Montant' };
const day: CustomField = { id: 'fday00000', type: 'date', label: 'Date' };
const definition = (...fields: CustomField[]): Definition => ({
  name: 'Chantiers',
  singular: 'chantier',
  plural: 'chantiers',
  icon: 'home',
  category: 'follow',
  access: 'team',
  fields: [title, ...fields],
});

describe('changer un module', () => {
  it('retire un champ et un choix absents au lieu de les perdre', () => {
    const next = definition({ ...state, label: 'Avancement', choices: [state.choices![1]!] });
    const { definition: merged, conversions } = mergeDefinition(definition(state, amount), next);
    expect(merged.fields).toEqual([
      title,
      {
        ...state,
        label: 'Avancement',
        choices: [state.choices![1], { ...state.choices![0], removed: true }],
      },
      { ...amount, removed: true },
    ]);
    expect(conversions).toEqual([]);
  });

  it('remet un champ retiré', () => {
    const before = definition({ ...amount, removed: true });
    expect(mergeDefinition(before, definition(amount)).definition.fields).toEqual([title, amount]);
  });

  it('dit quels champs changent de type', () => {
    const { conversions } = mergeDefinition(
      definition(amount),
      definition({ ...amount, type: 'text' }),
    );
    expect(conversions).toEqual([{ id: amount.id, from: 'amount' }]);
  });

  it('ne laisse jamais le nom ni un client changer de type', () => {
    expect(typesFor(title)).toEqual(['text']);
    expect(typesFor({ id: 'fclient00', type: 'client' })).toEqual(['client']);
    expect(typesFor({ id: 'fphone000', type: 'phone' })).not.toContain('number');
  });

  it('donne des identifiants qui ne ressemblent à aucun module de code', () => {
    expect(newId('own-')).toMatch(/^own-[a-z0-9]{8}$/);
    expect(newId('f')).not.toBe(newId('f'));
  });
});

describe('l’adresse de la liste', () => {
  const module = definition(state, amount, day);

  it('se relit telle qu’elle s’écrit', () => {
    const query = {
      q: 'toit',
      sort: '-famount00',
      page: '3',
      fstate000: 'cplanned0,none',
      famount00: '1000..',
      fday00000: '2027-01-01..2027-12-31',
    };
    expect(writeWanted(readWanted(query, module))).toEqual(query);
  });

  it('oublie ce qui n’a pas de sens', () => {
    const wanted = readWanted(
      {
        sort: "x'; DROP TABLE leads",
        page: '-4',
        fstate000: "' OR 1=1",
        famount00: 'a..b',
        title: 'x',
        fmissing0: '1',
        q: ['a'],
      },
      module,
    );
    expect(wanted).toEqual({ q: '', sort: 'created', down: true, page: 1, filters: [] });
    expect(writeWanted(wanted)).toEqual({});
  });

  it('ne filtre pas sur un champ retiré', () => {
    const { filters } = readWanted(
      { fstate000: 'cplanned0' },
      definition({ ...state, removed: true }),
    );
    expect(filters).toEqual([]);
  });
});

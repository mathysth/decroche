/** Les entrées d'un module, telles qu'elles passent entre le serveur et l'interface, et ce qu'on demande à leur liste */
import {
  activeFields,
  CHOICE_ID,
  isLinked,
  type CustomField,
  type Definition,
} from './definition.js';
import type { Stored } from './values.js';

/** Un client ou une personne, avec son nom pour l'afficher */
export interface Linked {
  id: number;
  name: string;
}
export type EntryValue = Stored | Linked;
export const isLinkedValue = (value: EntryValue | undefined): value is Linked =>
  typeof value === 'object';

export interface Entry {
  id: number;
  /** Par champ ; un champ vide est absent */
  values: Record<string, EntryValue>;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
}

export interface EntryPage {
  entries: Entry[];
  /** Toutes les pages ensemble */
  count: number;
  /** Total de chaque montant, en centimes */
  totals: Record<string, number>;
}

export interface BoardColumn {
  /** `none` : les entrées sans ce choix */
  id: string;
  count: number;
  /** Total du premier montant, en centimes ; null s'il n'y en a pas */
  total: number | null;
  /** Les plus récentes ; la suite se demande à la liste */
  entries: Entry[];
}

export interface FoundEntry {
  id: number;
  module: string;
  title: string;
}

/** Ce qu'un import CSV fera, ou vient de faire */
export interface ImportReport {
  /** Titres des colonnes du fichier, et le champ que chacune remplit */
  columns: { header: string; field: string | null }[];
  added: number;
  /** Lignes laissées de côté : numéro dans le fichier, champ et raison */
  problems: { line: number; field: string; reason: string }[];
  /** Combien de lignes en tout, sans les titres */
  total: number;
}

export const PAGE_SIZE = 50;
export const NONE = 'none';
export const ME = 'me';

/* ---- Ce qu'on demande à la liste, écrit dans l'adresse -------------------------------------------------------------- */

export type Filter = { field: CustomField } & (
  { kind: 'among'; values: string[] } | { kind: 'between'; from: string; to: string }
);
export interface Wanted {
  q: string;
  /** Un champ, `created` ou `updated` */
  sort: string;
  down: boolean;
  page: number;
  filters: Filter[];
}

const AMONG = new Set(['choice', 'boolean', 'person', 'client']);
const BETWEEN = new Set(['date', 'number', 'amount']);
export const canFilter = ({ type }: Pick<CustomField, 'type'>): boolean =>
  AMONG.has(type) || BETWEEN.has(type);

const VALUE: Partial<Record<CustomField['type'], RegExp>> = {
  choice: CHOICE_ID,
  boolean: /^(?:yes|no)$/,
  person: /^(?:me|[1-9]\d{0,14})$/,
  client: /^[1-9]\d{0,14}$/,
};
const BOUND: Partial<Record<CustomField['type'], RegExp>> = {
  date: /^\d{4}-\d{2}-\d{2}$/,
  number: /^-?\d{1,12}(?:\.\d{1,6})?$/,
  amount: /^\d{1,12}$/,
};

/** Une adresse abîmée donne la liste entière plutôt qu'une erreur. Les montants y sont en centimes. */
export function readWanted(
  query: Readonly<Record<string, unknown>>,
  definition: Pick<Definition, 'fields'>,
): Wanted {
  const text = (name: string): string => (typeof query[name] === 'string' ? query[name] : '');
  const fields = activeFields(definition);
  const sort = text('sort').replace(/^-/, '');
  const known =
    sort === 'created' || sort === 'updated' || fields.some((field) => field.id === sort);
  return {
    q: text('q').trim().slice(0, 200),
    sort: known ? sort : 'created',
    down: known ? text('sort').startsWith('-') : true,
    page: /^[1-9]\d{0,5}$/.test(text('page')) ? Number(text('page')) : 1,
    filters: fields.flatMap((field): Filter[] => {
      const written = text(field.id);
      if (!written) return [];
      if (AMONG.has(field.type)) {
        const values = written
          .split(',')
          .slice(0, 50)
          .filter((value) => value === NONE || VALUE[field.type]!.test(value));
        return values.length ? [{ field, kind: 'among', values }] : [];
      }
      const bound = BOUND[field.type];
      if (!bound) return [];
      const [from = '', to = ''] = written
        .split('..')
        .map((value) => (bound.test(value) ? value : ''));
      return from || to ? [{ field, kind: 'between', from, to }] : [];
    }),
  };
}

/** L'inverse, pour l'adresse de la page comme pour celle de l'API ; ce qui est au départ n'y est pas écrit */
export function writeWanted({ q, sort, down, page, filters }: Wanted): Record<string, string> {
  return {
    ...(q && { q }),
    ...((sort !== 'created' || !down) && { sort: `${down ? '-' : ''}${sort}` }),
    ...(page > 1 && { page: String(page) }),
    ...Object.fromEntries(
      filters.map((filter) => [
        filter.field.id,
        filter.kind === 'among' ? filter.values.join(',') : `${filter.from}..${filter.to}`,
      ]),
    ),
  };
}

/** Champs que la recherche écrite lit, en plus du nom et des clients */
export const isSearched = (field: Pick<CustomField, 'type'>): boolean =>
  !isLinked(field) && ['text', 'long_text', 'link', 'email', 'phone'].includes(field.type);

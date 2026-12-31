/**
 * Filtres de la page Clients dits en mots : pastilles à retirer une par une, nom de la liste sur la fiche d'un
 * client, résumé d'une vue enregistrée.
 */
import { kindLabel } from '../shared/trade';
import {
  readProductFieldKey,
  UNKNOWN_ACTIVITY,
  type Excluded,
  type ViewFilters,
  type ViewTodo,
} from '../shared/views';
import { tr, withColon } from '../shared/i18n';
import { productFieldState } from './lead-views';
import { SOURCE_LABELS } from './leads';
import { moduleFilters } from './modules/registry';
import { stepOfStatuses } from './pipeline';
import { products } from './products';
import { accountOptions } from './session';
import { SEGMENT_LABELS } from './stages';
import { statusLabel } from './statuses';
import { tags } from './tags';

export const TODO_FILTER_LABELS: Record<ViewTodo, string> = {
  callback: tr('À rappeler'),
  email: tr('E-mail à envoyer'),
  meeting: tr('Rendez-vous prévu'),
};
export const TODAY_FILTER_LABEL = tr('À faire aujourd’hui');
export const WEBSITE_FILTER_LABELS = {
  with: tr('A un site internet'),
  without: tr('Sans site internet'),
} as const;
export const OPENED_FILTER_LABELS = {
  yes: tr('A ouvert un e-mail'),
  maybe: tr('A peut-être ouvert'),
  no: tr('N’a jamais ouvert'),
} as const;
export const LINK_FILTER_LABELS = {
  sent: tr('Lien envoyé'),
  not_sent: tr('Lien pas encore envoyé'),
} as const;

export function activityLabel(value: ViewFilters['activities'][number]): string {
  return value === UNKNOWN_ACTIVITY ? tr('Pas encore de fiche') : kindLabel(value);
}
export function assigneeLabel(value: string): string {
  if (value === 'none') return tr('Personne');
  return accountOptions.value.find((account) => String(account.id) === value)?.name ?? value;
}

/** « Site web : avec lien du site » */
function productFieldLabel(key: string): string | undefined {
  const { productId } = readProductFieldKey(key);
  const product = products.value.find((item) => item.id === productId);
  const state = product && productFieldState(product.fields, key);
  return state && `${withColon(product.name)} ${state}`;
}

/** « Sauf Lyon, Paris » */
export const exceptLabel = (names: readonly string[]): string =>
  tr('Sauf {names}', { names: names.join(', ') });

const segmentLabel = (segment: NonNullable<ViewFilters['segment']>): string =>
  segment === 'today' ? TODAY_FILTER_LABEL : SEGMENT_LABELS[segment];
const tagLabel = (id: number) => tags.value.find((tag) => tag.id === id)?.label;
const productLabel = (id: number) => products.value.find((product) => product.id === id)?.name;

export interface ActiveFilter {
  key: string;
  label: string;
  /** Les filtres sans celui-ci */
  without: ViewFilters;
}

/** Un filtre actif par ligne : « Intéressé », « À rappeler », « Lyon, Paris » */
export function activeFilters(filters: ViewFilters): ActiveFilter[] {
  const list: ActiveFilter[] = [];
  const add = (key: string, label: string, change: Partial<ViewFilters>) =>
    list.push({ key, label, without: { ...filters, ...change } });
  const addList = <T>(
    key: keyof ViewFilters,
    values: readonly T[],
    label: (value: T) => string | undefined,
  ) => {
    if (values.length)
      add(key, values.flatMap((value) => label(value) ?? []).join(', '), { [key]: [] });
  };

  if (filters.segment) add('segment', segmentLabel(filters.segment), { segment: null });
  if (filters.statuses.length)
    add(
      'statuses',
      stepOfStatuses(filters.statuses)?.label ?? filters.statuses.map(statusLabel).join(', '),
      { statuses: [] },
    );
  for (const todo of filters.todos)
    add(`todo-${todo}`, TODO_FILTER_LABELS[todo], {
      todos: filters.todos.filter((other) => other !== todo),
    });
  if (filters.website) add('website', WEBSITE_FILTER_LABELS[filters.website], { website: null });
  if (filters.link) add('link', LINK_FILTER_LABELS[filters.link], { link: null });
  if (filters.opened) add('opened', OPENED_FILTER_LABELS[filters.opened], { opened: null });
  addList('activities', filters.activities, activityLabel);
  addList('sources', filters.sources, (value) => SOURCE_LABELS[value]);
  addList('cities', filters.cities, (value) => value);
  addList('tags', filters.tags, tagLabel);
  for (const { id, options } of moduleFilters.value) {
    const chosen = filters.modules[id] ?? [];
    if (!chosen.length) continue;
    const names = options().filter(({ value }) => chosen.includes(value));
    add(id, names.map(({ label }) => label).join(', '), {
      modules: { ...filters.modules, [id]: [] },
    });
  }
  addList('products', filters.products, productLabel);
  addList('productFields', filters.productFields, productFieldLabel);
  addList('assignees', filters.assignees, assigneeLabel);

  const { excluded } = filters;
  const addExcept = <T>(
    key: keyof Excluded,
    values: readonly T[],
    label: (value: T) => string | undefined,
  ) => {
    if (values.length)
      add(`except-${key}`, exceptLabel(values.flatMap((value) => label(value) ?? [])), {
        excluded: { ...excluded, [key]: [] },
      });
  };
  addExcept('segments', excluded.segments, segmentLabel);
  const step = stepOfStatuses(excluded.statuses);
  if (step) addExcept('statuses', [step.label], (label) => label);
  else addExcept('statuses', excluded.statuses, statusLabel);
  addExcept('todos', excluded.todos, (todo) => TODO_FILTER_LABELS[todo]);
  addExcept('opened', excluded.opened, (state) => OPENED_FILTER_LABELS[state]);
  addExcept('activities', excluded.activities, activityLabel);
  addExcept('sources', excluded.sources, (value) => SOURCE_LABELS[value]);
  addExcept('cities', excluded.cities, (value) => value);
  addExcept('tags', excluded.tags, tagLabel);
  for (const { id, options } of moduleFilters.value) {
    const values = excluded.modules[id] ?? [];
    if (!values.length) continue;
    const names = options().filter(({ value }) => values.includes(value));
    add(`except-${id}`, exceptLabel(names.map(({ label }) => label)), {
      excluded: { ...excluded, modules: { ...excluded.modules, [id]: [] } },
    });
  }
  addExcept('products', excluded.products, productLabel);
  addExcept('productFields', excluded.productFields, productFieldLabel);
  addExcept('assignees', excluded.assignees, assigneeLabel);
  return list;
}

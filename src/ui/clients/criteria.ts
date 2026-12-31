/**
 * Les filtres à cliquer, pour ce qu'on ne pense pas à écrire dans la recherche. Chaque choix dit combien de
 * clients il garde, sans compter les autres choix du même filtre.
 */
import { computed } from 'vue';

import { everOpened } from '../../shared/email-tracking';
import { tr, trServer } from '../../shared/i18n';
import { kindChoices, kindPlural, leadKinds } from '../../shared/trade';
import type { LeadSummary } from '../../shared/types';
import {
  EMPTY_FILTERS,
  EVERY_FIELD,
  productFieldKey,
  VIEW_OPENED,
  readProductFieldKey,
  type Excluded,
  type ViewFilters,
  type ViewTodo,
  UNKNOWN_ACTIVITY,
} from '../../shared/views';
import {
  activeFilters,
  activityLabel,
  assigneeLabel,
  LINK_FILTER_LABELS,
  OPENED_FILTER_LABELS,
  TODO_FILTER_LABELS,
} from '../filter-labels';
import { capitalize } from '../format';
import {
  activityOf,
  assignedOf,
  cityOf,
  hasOwnWebsite,
  hasProductField,
  matchesView,
  productFieldState,
} from '../lead-views';
import { leads, SOURCE_LABELS, sourceKind, type SourceKind } from '../leads';
import { hasScores, moduleColumns, moduleFilters } from '../modules/registry';
import type { LeadFilter } from '../modules/types';
import { steps } from '../pipeline';
import { products } from '../products';
import { isAdmin } from '../session';
import { hasCallback, hasEmailTodo, inSegment, type Segment } from '../stages';
import { statusesOf } from '../../shared/statuses';
import { statusDot, statuses } from '../statuses';
import { tags } from '../tags';
import { now } from './inbox';
import { filters, setFilters, type SortKey } from './list';

export interface Choice {
  value: string;
  label: string;
  count: number;
  on: boolean;
  dot?: string;
  /** Un statut dans une étape qui en réunit plusieurs */
  inner?: boolean;
  toggle: () => void;
  /** Écarté : « tout le monde, sauf ceux-là » */
  off?: boolean;
  /** Écarter, ou ne plus écarter. Absent quand l'autre choix dit déjà le contraire (« Avec un site », « Sans site »). */
  exclude?: () => void;
}
export interface Criterion {
  key: string;
  label: string;
  choices: Choice[];
}

type ListKey = {
  [K in keyof ViewFilters]: ViewFilters[K] extends readonly unknown[] ? K : never;
}[keyof ViewFilters];

/** Les clients gardés par tous les autres filtres */
function others(cleared: Partial<ViewFilters>): LeadSummary[] {
  const rest = { ...filters.value, ...cleared };
  return leads.value.filter((lead) => matchesView(lead, rest, now.value));
}
function toggled<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

type ExcludedKey = Exclude<keyof Excluded, 'modules'>;
const setExcluded = (next: Partial<Excluded>): Pick<ViewFilters, 'excluded'> => ({
  excluded: { ...filters.value.excluded, ...next },
});
/** Une valeur est gardée ou écartée, jamais les deux : choisir l'un enlève l'autre */
function exclusion(
  values: readonly (string | number)[],
  excluded: readonly (string | number)[],
  save: (values: (string | number)[]) => Pick<ViewFilters, 'excluded'>,
  /** Les filtres sans ces valeurs */
  dropped: () => Partial<ViewFilters>,
) {
  const off = values.length > 0 && values.every((value) => excluded.includes(value));
  const rest = excluded.filter((value) => !values.includes(value));
  return {
    off,
    exclude: () => setFilters(off ? save(rest) : { ...dropped(), ...save([...rest, ...values]) }),
    /** À joindre au choix de ces valeurs */
    allowed: save(rest),
  };
}
const excluding = (
  key: ExcludedKey,
  values: readonly (string | number)[],
  dropped: () => Partial<ViewFilters>,
) =>
  exclusion(values, filters.value.excluded[key], (next) => setExcluded({ [key]: next }), dropped);

/** Un filtre à plusieurs valeurs : seules celles qui servent sont proposées */
function listCriterion<T extends string | number>(
  key: ListKey & ExcludedKey,
  label: string,
  options: { value: T; label: string; dot?: string }[],
  valuesOf: (lead: LeadSummary) => readonly T[],
): Criterion {
  return choicesOf(
    {
      key,
      label,
      chosen: filters.value[key] as readonly unknown[] as readonly T[],
      excluded: filters.value.excluded[key] as readonly unknown[] as readonly T[],
    },
    options,
    valuesOf,
    (values) => ({ [key]: values }),
    (values) => setExcluded({ [key]: values }),
  );
}

/** Le même, pour le filtre d'un module */
const moduleCriterion = (filter: LeadFilter & { id: string }): Criterion =>
  choicesOf(
    {
      key: filter.id,
      label: filter.label,
      chosen: filters.value.modules[filter.id] ?? [],
      excluded: filters.value.excluded.modules[filter.id] ?? [],
    },
    filter.options(),
    filter.values,
    (values) => ({ modules: { ...filters.value.modules, [filter.id]: [...values] } }),
    (values) =>
      setExcluded({ modules: { ...filters.value.excluded.modules, [filter.id]: [...values] } }),
  );

function choicesOf<T extends string | number>(
  {
    key,
    label,
    chosen,
    excluded,
  }: { key: string; label: string; chosen: readonly T[]; excluded: readonly T[] },
  options: readonly { value: T; label: string; dot?: string }[],
  valuesOf: (lead: LeadSummary) => readonly T[],
  change: (values: readonly T[]) => Partial<ViewFilters>,
  changeExcluded: (values: readonly (string | number)[]) => Pick<ViewFilters, 'excluded'>,
): Criterion {
  const counts = new Map<T, number>();
  for (const lead of others({ ...change([]), ...changeExcluded([]) }))
    for (const value of new Set(valuesOf(lead))) counts.set(value, (counts.get(value) ?? 0) + 1);
  return {
    key,
    label,
    choices: options
      .map(({ value, ...option }) => {
        const { allowed, ...except } = exclusion([value], excluded, changeExcluded, () =>
          change(chosen.filter((item) => item !== value)),
        );
        return {
          ...option,
          ...except,
          value: String(value),
          count: counts.get(value) ?? 0,
          on: chosen.includes(value),
          toggle: () => setFilters({ ...change(toggled(chosen, value)), ...allowed }),
        };
      })
      .filter((choice) => choice.count || choice.on || choice.off),
  };
}

function stepCriterion(): Criterion {
  const chosen = filters.value.statuses;
  const pool = others({ statuses: [], ...setExcluded({ statuses: [] }) });
  const count = (keys: readonly string[]) =>
    pool.filter((lead) => statusesOf(lead).some((key) => keys.includes(key))).length;
  return {
    key: 'statuses',
    label: tr('Étape'),
    choices: steps.value.flatMap((step) => {
      const all = step.statuses.every((status) => chosen.includes(status));
      const without = (keys: readonly string[]) => () => ({
        statuses: chosen.filter((status) => !keys.includes(status)),
      });
      const { allowed, ...except } = excluding('statuses', step.statuses, without(step.statuses));
      const whole: Choice = {
        ...except,
        value: step.key,
        label: step.label,
        dot: step.color,
        count: count(step.statuses),
        on: all && !!step.statuses.length,
        toggle: () =>
          setFilters({
            statuses: all
              ? chosen.filter((status) => !step.statuses.includes(status))
              : [...new Set([...chosen, ...step.statuses])],
            ...allowed,
          }),
      };
      if (step.statuses.length < 2) return [whole];
      return [
        whole,
        ...statuses.value
          .filter((status) => step.statuses.includes(status.key))
          .map((status) => {
            const inner = excluding('statuses', [status.key], without([status.key]));
            return {
              off: inner.off && !except.off,
              // Toute l'étape était écartée : il ne reste que ce statut
              exclude: except.off
                ? () =>
                    setFilters(
                      setExcluded({
                        statuses: [
                          ...filters.value.excluded.statuses.filter(
                            (key) => !step.statuses.includes(key),
                          ),
                          status.key,
                        ],
                      }),
                    )
                : inner.exclude,
              value: `status-${status.key}`,
              label: trServer(status.label),
              dot: statusDot(status.key),
              inner: true,
              count: count([status.key]),
              on: chosen.includes(status.key) && !all,
              toggle: () =>
                setFilters({ statuses: toggled(all ? [] : chosen, status.key), ...inner.allowed }),
            };
          }),
      ];
    }),
  };
}

function todoCriterion(): Criterion {
  const { segment, todos } = filters.value;
  const pool = others({ segment: null, todos: [], ...setExcluded({ segments: [], todos: [] }) });
  const count = (test: (lead: LeadSummary) => boolean) => pool.filter(test).length;
  const bySegment = (value: Segment & NonNullable<ViewFilters['segment']>, label: string) => {
    const { allowed, ...except } = excluding('segments', [value], () => ({
      segment: segment === value ? null : segment,
    }));
    return {
      ...except,
      value,
      label,
      count: count((lead) => inSegment(lead, value, now.value)),
      on: segment === value,
      toggle: () => setFilters({ segment: segment === value ? null : value, ...allowed }),
    };
  };
  const has: Record<ViewTodo, (lead: LeadSummary) => boolean> = {
    callback: (lead) => hasCallback(lead, now.value),
    email: (lead) => hasEmailTodo(lead, now.value),
    meeting: (lead) => lead.meetings.length > 0,
  };
  const byTodo = (value: ViewTodo) => {
    const { allowed, ...except } = excluding('todos', [value], () => ({
      todos: todos.filter((todo) => todo !== value),
    }));
    return {
      ...except,
      value,
      label: TODO_FILTER_LABELS[value],
      count: count(has[value]),
      on: todos.includes(value),
      toggle: () => setFilters({ todos: toggled(todos, value), ...allowed }),
    };
  };
  return {
    key: 'todos',
    label: tr('À faire'),
    choices: [
      bySegment('today', tr('Aujourd’hui')),
      bySegment('to_call', tr('À appeler')),
      byTodo('meeting'),
      byTodo('callback'),
      byTodo('email'),
      bySegment('replied', tr('A répondu')),
      bySegment('waiting', tr('En attente')),
    ].filter((choice) => choice.count || choice.on || choice.off),
  };
}

/** À part de l'étape : « Intéressé » et « Lien envoyé » se cochent ensemble */
function linkCriterion(): Criterion {
  const chosen = filters.value.link;
  const pool = others({ link: null });
  return {
    key: 'link',
    label: tr('Lien'),
    choices: (['sent', 'not_sent'] as const).map((value) => ({
      value,
      label: LINK_FILTER_LABELS[value],
      count: pool.filter((lead) => !!lead.linkSentAt === (value === 'sent')).length,
      on: chosen === value,
      toggle: () => setFilters({ link: chosen === value ? null : value }),
    })),
  };
}

/** Seulement ceux à qui Décroche a écrit : pour les autres, on ne sait pas */
function openedCriterion(): Criterion {
  const chosen = filters.value.opened;
  const pool = others({ opened: null, ...setExcluded({ opened: [] }) }).filter(
    (lead) => lead.sentEmails,
  );
  return {
    key: 'opened',
    label: tr('E-mails reçus'),
    choices: VIEW_OPENED.map((value) => {
      const { allowed, ...except } = excluding('opened', [value], () => ({
        opened: chosen === value ? null : chosen,
      }));
      return {
        ...except,
        value,
        label: OPENED_FILTER_LABELS[value],
        count: pool.filter((lead) => everOpened(lead.sentEmails!) === value).length,
        on: chosen === value,
        toggle: () => setFilters({ opened: chosen === value ? null : value, ...allowed }),
      };
    }).filter((choice) => choice.count || choice.on || choice.off),
  };
}

function websiteCriterion(): Criterion {
  const chosen = filters.value.website;
  const pool = others({ website: null });
  const choice = (value: 'with' | 'without', label: string): Choice => ({
    value,
    label,
    count: pool.filter((lead) => hasOwnWebsite(lead) === (value === 'with')).length,
    on: chosen === value,
    toggle: () => setFilters({ website: chosen === value ? null : value }),
  });
  return {
    key: 'website',
    label: tr('Site internet'),
    choices: [choice('with', tr('Avec un site')), choice('without', tr('Sans site'))],
  };
}

/** Un champ est rempli ou ne l'est pas : choisir l'un enlève l'autre. « Tout rempli » remplace le détail. */
function isReplacedBy(key: string, chosen: string): boolean {
  const [old, next] = [readProductFieldKey(key), readProductFieldKey(chosen)];
  return (
    key !== chosen &&
    old.productId === next.productId &&
    (old.fieldId === next.fieldId || [old.fieldId, next.fieldId].includes(EVERY_FIELD))
  );
}

/** Par produit, et pour chacun ses champs : « Site web », ceux dont le lien est rempli, ceux où il reste à le remplir */
function productCriterion(): Criterion {
  const { products: chosen, productFields } = filters.value;
  const pool = others({
    products: [],
    productFields: [],
    ...setExcluded({ products: [], productFields: [] }),
  });
  const count = (test: (lead: LeadSummary) => boolean) => pool.filter(test).length;
  return {
    key: 'products',
    label: tr('Produits'),
    choices: products.value.flatMap(({ id, name, fields }) => {
      const { allowed, ...except } = excluding('products', [id], () => ({
        products: chosen.filter((other) => other !== id),
        productFields: productFields.filter((key) => readProductFieldKey(key).productId !== id),
      }));
      const whole: Choice = {
        ...except,
        value: String(id),
        label: name,
        count: count((lead) => !!lead.salesPlan?.productIds.includes(id)),
        on: chosen.includes(id),
        // Tout le produit : ses champs ne trient plus
        toggle: () =>
          setFilters({
            products: toggled(chosen, id),
            productFields: productFields.filter((key) => readProductFieldKey(key).productId !== id),
            ...allowed,
          }),
      };
      if (!whole.count && !whole.on && !whole.off) return [];
      const keys = [...(fields.length > 1 ? [EVERY_FIELD] : []), ...fields.map((field) => field.id)]
        .flatMap((fieldId) => [true, false].map((filled) => ({ productId: id, fieldId, filled })))
        .map(productFieldKey);
      return [
        whole,
        ...keys.map((key) => {
          const field = excluding('productFields', [key], () => ({
            productFields: productFields.filter((other) => other !== key),
          }));
          return {
            off: field.off,
            exclude: field.exclude,
            value: key,
            label: capitalize(productFieldState(fields, key) ?? ''),
            inner: true,
            count: count((lead) => hasProductField(lead.salesPlan, key)),
            on: productFields.includes(key),
            toggle: () =>
              setFilters({
                products: chosen.filter((other) => other !== id),
                productFields: toggled(
                  productFields.filter((other) => !isReplacedBy(other, key)),
                  key,
                ),
                ...field.allowed,
              }),
          };
        }),
      ];
    }),
  };
}

export const criteria = computed<Criterion[]>(() => {
  const cities = new Map<string, number>();
  for (const lead of leads.value) cities.set(cityOf(lead), (cities.get(cityOf(lead)) ?? 0) + 1);
  const people = [...new Set(leads.value.map(assignedOf))];
  return [
    stepCriterion(),
    linkCriterion(),
    openedCriterion(),
    todoCriterion(),
    listCriterion(
      'activities',
      tr('Type'),
      [...kindChoices().map(({ id }) => id), UNKNOWN_ACTIVITY].map((value) => ({
        value,
        label: activityLabel(value),
      })),
      (lead) => [activityOf(lead)],
    ),
    websiteCriterion(),
    listCriterion(
      'cities',
      tr('Ville'),
      [...cities]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([value]) => ({ value, label: value === '—' ? tr('Ville inconnue') : value })),
      (lead) => [cityOf(lead)],
    ),
    listCriterion(
      'tags',
      tr('Étiquettes'),
      tags.value.map((tag) => ({ value: tag.id, label: tag.label, dot: tag.color })),
      (lead) => lead.tagIds,
    ),
    ...moduleFilters.value.map(moduleCriterion),
    productCriterion(),
    listCriterion(
      'sources',
      tr('Trouvé par'),
      (Object.keys(SOURCE_LABELS) as SourceKind[]).map((value) => ({
        value,
        label: SOURCE_LABELS[value],
      })),
      (lead) => [sourceKind(lead.source)],
    ),
    ...(isAdmin.value
      ? [
          listCriterion(
            'assignees',
            tr('Suivi par'),
            people.map((value) => ({ value, label: assigneeLabel(value) })),
            (lead) => [assignedOf(lead)],
          ),
        ]
      : []),
  ].filter((criterion) => criterion.choices.length);
});

/** Combien de filtres cliqués sont posés */
export const filterCount = computed(() => activeFilters(filters.value).length);
export function clearFilters(): void {
  filters.value = { ...EMPTY_FILTERS, sort: filters.value.sort };
}

/** Ordres proposés dans le menu ; le tableau trie aussi par ses en-têtes */
/** Dans l'ordre habituel, puis à l'envers quand on le choisit une deuxième fois */
const SORTS: { key: SortKey; label: string; reversed: string }[] = [
  { key: 'next', label: tr('Le plus pressé d’abord'), reversed: tr('Le moins pressé d’abord') },
  {
    key: 'score',
    label: tr('Les plus prometteurs d’abord'),
    reversed: tr('Les moins prometteurs d’abord'),
  },
  {
    key: 'lastCall',
    label: tr('Appelés récemment d’abord'),
    reversed: tr('Pas appelés depuis longtemps d’abord'),
  },
  { key: 'name', label: tr('Par nom, de A à Z'), reversed: tr('Par nom, de Z à A') },
  { key: 'city', label: tr('Par ville, de A à Z'), reversed: tr('Par ville, de Z à A') },
  { key: 'status', label: tr('Par étape'), reversed: tr('Par étape, la dernière d’abord') },
];
/** Rangé par identifiant : le premier et le dernier type disent le sens */
function activitySort() {
  const ids = leadKinds()
    .map(({ id }) => id)
    .sort();
  if (ids.length < 2) return [];
  const first = (id: string) => tr('{kinds} d’abord', { kinds: kindPlural(id) });
  return [{ key: 'activity', label: first(ids[0]!), reversed: first(ids.at(-1)!) }];
}
export const sorts = computed(() => [
  ...SORTS.filter(({ key }) => key !== 'score' || hasScores.value),
  ...activitySort(),
  ...moduleColumns.value.flatMap(({ key, sort }) =>
    sort ? [{ key, label: sort.label, reversed: sort.reversed }] : [],
  ),
]);

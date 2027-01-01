/**
 * Saved views of the Clients page: each account has its own, each a named set of filters. Without a default view chosen
 * by the user, the page shows all clients.
 */
import { z } from 'zod';
import { tr } from './i18n.js';

/** Journey stages (the calculation is in ui/stages.ts) */
/** `other`: prospects in a custom status created by the admin, which the app leaves alone */
export const STAGES = [
  'to_call',
  'to_email',
  'waiting',
  'replied',
  'won',
  'closed',
  'other',
] as const;
/** A view's stage filter: “Today” (what needs an action) or a stage */
export const VIEW_SEGMENTS = ['today', ...STAGES] as const;
/** No record yet; the other values are business types */
export const UNKNOWN_ACTIVITY = 'inconnu';
export const VIEW_SOURCES = ['recherche', 'import', 'manuel', 'autre'] as const;
/** Planned callback, email to send, upcoming appointment */
export const VIEW_TODOS = ['callback', 'email', 'meeting'] as const;
export type ViewTodo = (typeof VIEW_TODOS)[number];
export const VIEW_WEBSITES = ['with', 'without'] as const;
export const VIEW_LINKS = ['sent', 'not_sent'] as const;
/** Core sort orders; a module adds some with its columns */
export const VIEW_SORT_KEYS = [
  'name',
  'city',
  'activity',
  'status',
  'next',
  'score',
  'lastCall',
] as const;

export const VIEW_OPENED = ['yes', 'maybe', 'no'] as const;

/** Filters brought by modules, “<module>:<filtre>” → values. Disabled module: kept, with no effect. */
const ModuleValues = z.record(
  z.string().regex(/^[a-z][a-z0-9-]*:[\w-]{1,40}$/),
  z.array(z.union([z.number().int(), z.string().max(80)])).max(50),
);
const ProductFieldKeys = z.array(z.string().regex(/^\d+\/[\w-]{1,60}\/(?:filled|empty)$/)).max(50);

/** What we do not want to see: a client is excluded as soon as they have any one of these values */
export const ExcludedSchema = z.object({
  segments: z.array(z.enum(VIEW_SEGMENTS)).max(10).default([]),
  statuses: z.array(z.string().max(40)).max(50).default([]),
  activities: z.array(z.string().max(40)).max(20).default([]),
  sources: z.array(z.enum(VIEW_SOURCES)).max(5).default([]),
  cities: z.array(z.string().max(120)).max(200).default([]),
  assignees: z.array(z.string().max(20)).max(100).default([]),
  tags: z.array(z.number().int().positive()).max(50).default([]),
  products: z.array(z.number().int().positive()).max(50).default([]),
  productFields: ProductFieldKeys.default([]),
  todos: z.array(z.enum(VIEW_TODOS)).max(5).default([]),
  opened: z.array(z.enum(VIEW_OPENED)).max(3).default([]),
  modules: ModuleValues.default({}),
});
export type Excluded = z.infer<typeof ExcludedSchema>;

export const ViewFiltersSchema = z.object({
  segment: z.enum(VIEW_SEGMENTS).nullable().default(null),
  /** Status keys (managed by the admin) */
  statuses: z.array(z.string().max(40)).max(50).default([]),
  activities: z.array(z.string().max(40)).max(20).default([]),
  sources: z.array(z.enum(VIEW_SOURCES)).max(5).default([]),
  cities: z.array(z.string().max(120)).max(200).default([]),
  /** Account identifier as text, or 'none' (admin) */
  assignees: z.array(z.string().max(20)).max(100).default([]),
  /** Tags: the prospect has at least one */
  tags: z.array(z.number().int().positive()).max(50).default([]),
  /** Products: we plan to sell them one of them */
  products: z.array(z.number().int().positive()).max(50).default([]),
  /** Fields of these products, filled in or not yet: “2/website-link/filled” (see ProductFieldFilter) */
  productFields: ProductFieldKeys.default([]),
  /** What is left to do with them, whatever their stage; ticked together, both are required */
  todos: z.array(z.enum(VIEW_TODOS)).max(5).default([]),
  /** A un site internet, ou n'en a pas */
  website: z.enum(VIEW_WEBSITES).nullable().default(null),
  /** They received the link, or not yet; combines with their stage (interested, not interested…) */
  link: z.enum(VIEW_LINKS).nullable().default(null),
  /** They opened at least one email sent by Décroche, or never opened any */
  opened: z.enum(VIEW_OPENED).nullable().default(null),
  modules: ModuleValues.default({}),
  excluded: ExcludedSchema.prefault({}),
  sort: z
    .object({
      key: z.string().regex(/^[a-zA-Z][\w-]{0,39}$/),
      dir: z.union([z.literal(1), z.literal(-1)]),
    })
    .nullable()
    .default(null),
});
export type ViewFilters = z.infer<typeof ViewFiltersSchema>;

export const AI_SEARCH_MODES = ['filters', 'records'] as const;
/** AI search kept on its own: filters, which follow the clients, or the records found that day */
export const AiSearchSchema = z.object({
  query: z.string(),
  mode: z.enum(AI_SEARCH_MODES),
  /** Last read */
  at: z.string(),
  /** Only for `records` */
  matches: z.array(z.object({ id: z.number().int(), reason: z.string() })).default([]),
  reviewed: z.number().int().default(0),
  available: z.number().int().default(0),
});
export type AiSearch = z.infer<typeof AiSearchSchema>;

export interface LeadView {
  id: number;
  name: string;
  filters: ViewFilters;
  isDefault: boolean;
  position: number;
  /** Null: list made by hand */
  ai: AiSearch | null;
}

export const EMPTY_FILTERS: ViewFilters = ViewFiltersSchema.parse({});
export const hasExclusions = ({ modules, ...lists }: Excluded): boolean =>
  [...Object.values(lists), ...Object.values(modules)].some((values) => values.length > 0);

/** All the product's fields at once: they are filled in, or some are missing */
export const EVERY_FIELD = 'all';
/**
 * A product to sell them with a field filled in, or not yet: “Website” with its link is a site already made. Works for
 * any field added on the Products page. Written as text to fit with the other filters.
 */
export interface ProductFieldFilter {
  productId: number;
  fieldId: string;
  filled: boolean;
}
export const productFieldKey = ({ productId, fieldId, filled }: ProductFieldFilter): string =>
  `${productId}/${fieldId}/${filled ? 'filled' : 'empty'}`;
export function readProductFieldKey(key: string): ProductFieldFilter {
  const [productId, fieldId, state] = key.split('/');
  return { productId: Number(productId), fieldId: fieldId ?? '', filled: state === 'filled' };
}

/**
 * Views created for each account on its first visit: “Today”, one view per status (the admin's statuses, in their
 * order), the email-related stages, then “All”.
 */
export function defaultViews(
  statuses: { key: string; label: string }[],
): { name: string; filters: Partial<ViewFilters> }[] {
  return [
    { name: tr('Aujourd’hui'), filters: { segment: 'today' } },
    ...statuses.map((status) => ({ name: status.label, filters: { statuses: [status.key] } })),
    { name: tr('E-mail à envoyer'), filters: { segment: 'to_email' } },
    { name: tr('En attente'), filters: { segment: 'waiting' } },
    { name: tr('Réponse reçue'), filters: { segment: 'replied' } },
    { name: tr('Tous'), filters: {} },
  ];
}

/** View of a single status, created with it: it is followed when renamed or deleted */
export function isStatusView(filters: ViewFilters, key: string): boolean {
  return (
    filters.statuses.length === 1 &&
    filters.statuses[0] === key &&
    filters.segment === null &&
    filters.activities.length + filters.sources.length + filters.cities.length === 0 &&
    filters.assignees.length === 0 &&
    filters.tags.length === 0 &&
    Object.values(filters.modules).every((values) => !values.length) &&
    filters.products.length === 0 &&
    filters.productFields.length === 0 &&
    filters.todos.length === 0 &&
    filters.website === null &&
    filters.link === null &&
    filters.opened === null &&
    !hasExclusions(filters.excluded)
  );
}

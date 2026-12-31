/**
 * Vues enregistrées de la page Clients : chaque compte a les siennes, chacune un jeu de filtres nommé. Sans vue
 * par défaut choisie par l'utilisateur, la page montre tous les clients.
 */
import { z } from 'zod';
import { tr } from './i18n.js';

/** Étapes du parcours (le calcul est dans ui/stages.ts) */
/** `other` : prospects dans un statut libre créé par l'admin, que l'appli laisse tranquilles */
export const STAGES = [
  'to_call',
  'to_email',
  'waiting',
  'replied',
  'won',
  'closed',
  'other',
] as const;
/** Filtre d'étape d'une vue : « Aujourd'hui » (ce qui demande une action) ou une étape */
export const VIEW_SEGMENTS = ['today', ...STAGES] as const;
/** Pas encore de fiche ; les autres valeurs sont des types d'établissements */
export const UNKNOWN_ACTIVITY = 'inconnu';
export const VIEW_SOURCES = ['recherche', 'import', 'manuel', 'autre'] as const;
/** Rappel prévu, e-mail à envoyer, rendez-vous à venir */
export const VIEW_TODOS = ['callback', 'email', 'meeting'] as const;
export type ViewTodo = (typeof VIEW_TODOS)[number];
export const VIEW_WEBSITES = ['with', 'without'] as const;
export const VIEW_LINKS = ['sent', 'not_sent'] as const;
/** Ordres du noyau ; un module en ajoute avec ses colonnes  */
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

/** Filtres apportés par les modules, « <module>:<filtre> » → valeurs. Module éteint : gardés, sans effet. */
const ModuleValues = z.record(
  z.string().regex(/^[a-z][a-z0-9-]*:[\w-]{1,40}$/),
  z.array(z.union([z.number().int(), z.string().max(80)])).max(50),
);
const ProductFieldKeys = z.array(z.string().regex(/^\d+\/[\w-]{1,60}\/(?:filled|empty)$/)).max(50);

/** Ce qu'on ne veut pas voir : un client part dès qu'il a une seule de ces valeurs */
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
  /** Clés des statuts (gérés par l'admin) */
  statuses: z.array(z.string().max(40)).max(50).default([]),
  activities: z.array(z.string().max(40)).max(20).default([]),
  sources: z.array(z.enum(VIEW_SOURCES)).max(5).default([]),
  cities: z.array(z.string().max(120)).max(200).default([]),
  /** Identifiant du compte en texte, ou 'none' (admin) */
  assignees: z.array(z.string().max(20)).max(100).default([]),
  /** Tags : le prospect en a au moins un */
  tags: z.array(z.number().int().positive()).max(50).default([]),
  /** Produits : on compte lui vendre l'un d'eux */
  products: z.array(z.number().int().positive()).max(50).default([]),
  /** Champs de ces produits, remplis ou pas encore : « 2/website-link/filled » (voir ProductFieldFilter) */
  productFields: ProductFieldKeys.default([]),
  /** Ce qu'il reste à faire avec lui, quelle que soit son étape ; cochés ensemble, il faut les deux */
  todos: z.array(z.enum(VIEW_TODOS)).max(5).default([]),
  /** A un site internet, ou n'en a pas */
  website: z.enum(VIEW_WEBSITES).nullable().default(null),
  /** Il a reçu le lien, ou pas encore ; se croise avec son étape (intéressé, pas intéressé…) */
  link: z.enum(VIEW_LINKS).nullable().default(null),
  /** Il a ouvert au moins un e-mail envoyé par Décroche, ou n'en a jamais ouvert */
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
/** Recherche IA gardée toute seule : des filtres, qui suivent les clients, ou les fiches trouvées ce jour-là */
export const AiSearchSchema = z.object({
  query: z.string(),
  mode: z.enum(AI_SEARCH_MODES),
  /** Dernière lecture */
  at: z.string(),
  /** Seulement pour `records` */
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
  /** Null : liste faite à la main */
  ai: AiSearch | null;
}

export const EMPTY_FILTERS: ViewFilters = ViewFiltersSchema.parse({});
export const hasExclusions = ({ modules, ...lists }: Excluded): boolean =>
  [...Object.values(lists), ...Object.values(modules)].some((values) => values.length > 0);

/** Tous les champs du produit à la fois : ils sont remplis, ou il en manque */
export const EVERY_FIELD = 'all';
/**
 * Un produit à lui vendre dont un champ est rempli, ou pas encore : « Site web » avec son lien, c'est un site déjà fait.
 * Vaut pour n'importe quel champ ajouté dans la page Produits. Écrit en texte pour rejoindre les autres filtres.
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
 * Vues créées pour chaque compte à sa première visite : « Aujourd'hui », une vue par statut (les
 * statuts de l'admin, dans leur ordre), les étapes liées aux e-mails, puis « Tous ».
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

/** Vue d'un seul statut, créée avec lui : on la suit quand il est renommé ou supprimé */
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

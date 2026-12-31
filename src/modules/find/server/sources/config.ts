/**
 * Réglages des sources de données gratuites : valeurs par défaut, validation et lecture tolérante. Enregistrés
 * en JSON dans la table settings (clé `sourcesConfig`). Fonctions pures, testées dans logic.spec.ts et config.spec.ts.
 *
 * On coche des types de lieux (« Studios de répétition », « Salles de concert »…) ; chacun correspond
 * ici à des codes d'activité Sirene, des tags OpenStreetMap et des catégories Overture et Foursquare. Les listes par
 * source de la configuration (sirene.naf, osm.*, overture.*, foursquare.*) ne gardent que les ajouts faits à la main
 * (réglages avancés). effectiveSourcesConfig réunit les deux pour les connecteurs. Une configuration enregistrée avant
 * les types de lieux (sans placeKinds) est convertie à la lecture par migrateLegacyConfig.
 */
import { z } from 'zod';

import { type PlaceKindId, type PlaceKindInfo, searchTargets } from '../../../../sdk/server.js';

import {
  type PlanTerms,
  type SireneNafRule,
  type SourcesConfig,
  type TermsByKind,
} from '../../shared/types.js';
import { defaultEnabled, isSourceId } from './registry.js';

export const SOURCES_SETTING_KEY = 'sourcesConfig';

/** Quota gratuit mensuel du SKU « Text Search Enterprise » (téléphone et site sont des champs Enterprise) */
export const GOOGLE_FREE_TIER = 1_000;
/** Plafond le plus haut accepté : marge de 10 % sous le quota gratuit */
export const GOOGLE_MAX_CAP = 900;

/** Types de lieux proposés par les modules allumés */
export const placeKinds = (): readonly PlaceKindInfo[] => searchTargets().targets;

const defaultPlaceKinds = (): Record<PlaceKindId, boolean> =>
  Object.fromEntries(placeKinds().map(({ id, enabledByDefault }) => [id, enabledByDefault]));

/** Seuils proposés pour la confiance Overture : tous les lieux, la plupart, seulement les plus sûrs */
export const CONFIDENCE_LEVELS = { all: 0, most: 0.5, surest: 0.8 } as const;

/** Valeurs par défaut : types de lieux par défaut, aucun ajout à la main */
export function defaultSourcesConfig(): SourcesConfig {
  return {
    enabled: defaultEnabled(),
    placeKinds: defaultPlaceKinds(),
    sirene: { maxPagesPerQuery: 8, naf: [] },
    osm: { tags: {} },
    overture: { categories: {}, minConfidence: CONFIDENCE_LEVELS.most },
    foursquare: { categories: {} },
    google: { monthlyCap: 800 },
    cacheDays: 14,
    maxAreaDegrees: 2.5,
  };
}

const unique = (values: readonly string[]) => [...new Set(values)];

/**
 * Configuration lue par les connecteurs : les codes, tags et catégories des types de lieux cochés, plus les ajouts
 * faits à la main. Deux types qui partagent un code NAF (répétition et enregistrement : 59.20Z) donnent une seule règle
 * dont les mots du nom sont réunis ; une règle sans mot (tous les établissements du code) l'emporte.
 */
export function effectiveSourcesConfig(config: SourcesConfig): SourcesConfig {
  const kinds = placeKinds().filter((kind) => config.placeKinds[kind.id]);
  const rules = new Map<string, SireneNafRule>();
  const addRule = (rule: SireneNafRule) => {
    if (!rule.enabled) return;
    const key = `${rule.code}|${rule.entityType}`;
    const previous = rules.get(key);
    if (!previous) {
      rules.set(key, { ...rule, keywords: [...rule.keywords] });
      return;
    }
    previous.keywords =
      previous.keywords.length === 0 || rule.keywords.length === 0
        ? []
        : unique([...previous.keywords, ...rule.keywords]);
  };
  for (const kind of kinds)
    for (const naf of kind.naf) addRule({ ...naf, entityType: kind.entityType, enabled: true });
  for (const rule of config.sirene.naf) addRule(rule);
  const withKinds = (own: TermsByKind, pick: (kind: PlaceKindInfo) => string[]): TermsByKind => {
    const terms: TermsByKind = {};
    for (const kind of kinds)
      terms[kind.entityType] = [...(terms[kind.entityType] ?? []), ...pick(kind)];
    for (const [type, list] of Object.entries(own)) terms[type] = [...(terms[type] ?? []), ...list];
    return Object.fromEntries(Object.entries(terms).map(([type, list]) => [type, unique(list)]));
  };
  return {
    ...config,
    sirene: { ...config.sirene, naf: [...rules.values()] },
    osm: { tags: withKinds(config.osm.tags, ({ osm }) => osm) },
    overture: {
      ...config.overture,
      categories: withKinds(config.overture.categories, ({ overture }) => overture),
    },
    foursquare: {
      categories: withKinds(config.foursquare.categories, ({ foursquare }) => foursquare),
    },
  };
}

/** Les mots d'une source pour les types visés, dans l'ordre des types */
export const termsFor = (terms: TermsByKind, kinds: readonly string[]): string[] =>
  unique(kinds.flatMap((kind) => terms[kind] ?? []));
/** Le premier type visé dont un mot correspond */
export const kindMatching = (
  terms: TermsByKind,
  kinds: readonly string[],
  matches: (term: string) => boolean,
): string | null => kinds.find((kind) => terms[kind]?.some(matches)) ?? null;

/** Configuration enregistrée avant Listes complètes par source, sans types de lieux */
export type LegacySourcesConfig = Omit<SourcesConfig, 'placeKinds'> & {
  placeKinds?: Partial<Record<PlaceKindId, boolean | undefined>>;
};

/** Anciens mots enregistrés, sans équivalent exact dans un type de lieu */
const LEGACY_TAGS: Record<string, PlaceKindId[]> = {
  'studio~^(audio|music|recording|musical_instrument_practice|rehearsal)$': [
    'recording_studio',
    'rehearsal_studio',
  ],
};

/**
 * Convertit une configuration d'avant Un type de lieu est coché si l'un de ses codes NAF actifs, tags ou
 * catégories figurait dans la configuration ; ce qu'aucun type ne recouvre reste en ajout à la main. Les codes NAF
 * inactifs qu'aucun type ne recouvre sont abandonnés (ils n'étaient pas interrogés).
 */
export function migrateLegacyConfig(legacy: LegacySourcesConfig): SourcesConfig {
  if (legacy.placeKinds) {
    // Type de lieu ajouté après l'enregistrement : sa valeur par défaut
    const stored = legacy.placeKinds;
    const chosen: Record<PlaceKindId, boolean> = Object.fromEntries(
      placeKinds().map(({ id, enabledByDefault }) => [id, stored[id] ?? enabledByDefault]),
    );
    // Le choix fait pour un module éteint l'attend
    for (const [id, on] of Object.entries(stored)) chosen[id] ??= on ?? false;
    return { ...legacy, placeKinds: chosen };
  }
  const chosen: Record<PlaceKindId, boolean> = Object.fromEntries(
    placeKinds().map(({ id }) => [id, false]),
  );
  const osmCovered = new Map<string, PlaceKindId[]>(Object.entries(LEGACY_TAGS));
  const nafCovered = new Map<string, PlaceKindId[]>();
  const overtureCovered = new Map<string, PlaceKindId[]>();
  const fsqCovered = new Map<string, PlaceKindId[]>();
  const push = (map: Map<string, PlaceKindId[]>, key: string, id: PlaceKindId) =>
    map.set(key, [...(map.get(key) ?? []), id]);
  for (const kind of placeKinds()) {
    for (const naf of kind.naf) push(nafCovered, naf.code, kind.id);
    for (const tag of kind.osm) push(osmCovered, tag, kind.id);
    for (const category of kind.overture) push(overtureCovered, category, kind.id);
    for (const category of kind.foursquare) push(fsqCovered, category.toLowerCase(), kind.id);
  }
  const keepUncovered = (values: string[], map: Map<string, PlaceKindId[]>, lower = false) =>
    values.filter((value) => {
      const ids = map.get(lower ? value.toLowerCase() : value);
      for (const id of ids ?? []) chosen[id] = true;
      return !ids;
    });
  const naf = legacy.sirene.naf.filter((rule) => {
    const ids = nafCovered.get(rule.code);
    if (ids && rule.enabled) for (const id of ids) chosen[id] = true;
    return !ids && rule.enabled;
  });
  const uncovered = (terms: TermsByKind, map: Map<string, PlaceKindId[]>, lower = false) =>
    Object.fromEntries(
      Object.entries(terms).map(([type, list]) => [type, keepUncovered(list, map, lower)]),
    );
  return {
    ...legacy,
    placeKinds: chosen,
    sirene: { ...legacy.sirene, naf },
    osm: { tags: uncovered(legacy.osm.tags, osmCovered) },
    overture: {
      ...legacy.overture,
      categories: uncovered(legacy.overture.categories, overtureCovered),
    },
    foursquare: { categories: uncovered(legacy.foursquare.categories, fsqCovered, true) },
  };
}

const list = (max: number, item: z.ZodString) => z.array(item).max(max);

export const KindId = z.string().regex(/^[a-zA-Z][\w-]{0,39}$/, 'Type d’établissement inconnu');

const NafCode = z
  .string()
  .trim()
  .regex(/^\d{2}\.\d{2}[A-Z]$/, 'Code NAF : format 59.20Z attendu');
const NafRuleSchema = z.object({
  code: NafCode,
  label: z.string().trim().max(120),
  entityType: KindId,
  keywords: list(10, z.string().trim().min(1).max(40)),
  enabled: z.boolean(),
});

/** Sélecteur Overpass : clé=valeur ou clé~expression, sans guillemets ni crochets (aucune injection possible) */
const OsmSelector = z
  .string()
  .trim()
  .regex(
    /^[a-z0-9_:]+(=|~)[^"\\[\]\n;]{1,120}$/i,
    'Tag OSM : forme clé=valeur ou clé~expression attendue',
  );
const OvertureCategory = z
  .string()
  .trim()
  .regex(/^[a-z0-9_]{2,80}$/, 'Catégorie Overture : minuscules et « _ »');
const FsqCategory = z
  .string()
  .trim()
  .regex(/^[\p{L}0-9 &'’-]{2,60}$/u, 'Catégorie Foursquare : lettres, chiffres, espaces');

/** Type de lieu de Google Maps (`car_repair`) */
export const GoogleType = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9_]{1,59}$/, 'Type Google : minuscules et « _ »');
export const Word = z.string().trim().min(2, 'Deux lettres au moins').max(60);
/** Ce qu'une base sait nommer : les mêmes règles que pour les réglages faits à la main */
export const KindTerms = {
  words: list(10, Word),
  osm: list(15, OsmSelector),
  naf: list(15, NafCode),
  overture: list(30, OvertureCategory),
};

/** Proposé par l'IA : ce qui n'a pas la bonne forme est écarté. Une expression libre d'OpenStreetMap aussi. */
export function cleanTerms(terms: PlanTerms): PlanTerms {
  const keep = (values: readonly string[], item: z.ZodType<string>, max: number) =>
    unique(
      values.flatMap((value) => {
        const parsed = item.safeParse(value);
        return parsed.success ? [parsed.data] : [];
      }),
    ).slice(0, max);
  return {
    words: keep(terms.words, Word, 5),
    osm: keep(terms.osm, OsmSelector, 5).filter((tag) => /^[a-z0-9_:]+=[^*|()]+$/i.test(tag)),
    naf: keep(terms.naf, NafCode, 4),
    overture: keep(terms.overture, OvertureCategory, 5),
  };
}

const terms = (max: number, item: z.ZodString) => z.record(KindId, list(max, item));
/** Enregistré avant : `studioTags` et `venueTags` au lieu de `tags.studio` et `tags.venue` */
const byKind = (suffix: string, key: string) => (value: unknown) => {
  if (typeof value !== 'object' || value === null || key in value) return value;
  const {
    [`studio${suffix}`]: studio,
    [`venue${suffix}`]: venue,
    ...rest
  } = value as Record<string, unknown>;
  return studio || venue ? { ...rest, [key]: { studio: studio ?? [], venue: venue ?? [] } } : value;
};

/** Interrupteurs par source ; une source inconnue est oubliée par `knownOnly` */
export const EnabledSources = z.record(z.string().refine(isSourceId), z.boolean());
/** Une source ajoutée depuis prend sa valeur par défaut, une source retirée disparaît */
export function knownOnly(enabled: Record<string, boolean>): Record<string, boolean> {
  return Object.fromEntries(
    Object.entries(defaultEnabled()).map(([id, usual]) => [id, enabled[id] ?? usual]),
  );
}

/**
 * Forme reçue (PUT) ou enregistrée. placeKinds est facultatif pour lire une configuration d'avant Passer le
 * résultat par migrateLegacyConfig (parseSourcesConfig le fait).
 */
export const SourcesConfigSchema = z.object({
  enabled: EnabledSources,
  placeKinds: z.record(KindId, z.boolean().optional()).optional(),
  sirene: z.object({
    naf: z.array(NafRuleSchema).max(20),
    maxPagesPerQuery: z
      .number()
      .int()
      .min(1, 'Pages Sirene : 1 au moins')
      .max(40, 'Pages Sirene : 40 au plus'),
  }),
  osm: z.preprocess(byKind('Tags', 'tags'), z.object({ tags: terms(15, OsmSelector) })),
  overture: z.preprocess(
    byKind('Categories', 'categories'),
    z.object({
      categories: terms(30, OvertureCategory),
      minConfidence: z
        .number()
        .min(0, 'Confiance Overture : 0 au moins')
        .max(1, 'Confiance Overture : 1 au plus'),
    }),
  ),
  foursquare: z.preprocess(
    byKind('Categories', 'categories'),
    z.object({ categories: terms(30, FsqCategory) }),
  ),
  google: z.object({
    monthlyCap: z
      .number()
      .int('Plafond Google : nombre entier')
      .min(0, 'Plafond Google : 0 au moins')
      .max(GOOGLE_MAX_CAP, `Plafond Google : ${GOOGLE_MAX_CAP} au plus (quota gratuit : 1 000)`),
  }),
  cacheDays: z
    .number()
    .int()
    .min(0, 'Réutilisation : 0 jour au moins')
    .max(365, 'Réutilisation : 365 jours au plus'),
  maxAreaDegrees: z
    .number()
    .min(0.05, 'Zone maximale : 0,05° au moins')
    .max(20, 'Zone maximale : 20° au plus'),
});

/**
 * Réglages effectifs : la configuration enregistrée si elle est valide, sinon les valeurs par défaut. Une valeur abîmée
 * dans la base ne bloque jamais l'outil.
 */
export function resolveSourcesConfig(raw: string | undefined): {
  config: SourcesConfig;
  stored: boolean;
} {
  const defaults = defaultSourcesConfig();
  if (!raw) return { config: defaults, stored: false };
  try {
    const parsed = SourcesConfigSchema.safeParse(JSON.parse(raw));
    if (parsed.success) {
      const config = migrateLegacyConfig(parsed.data);
      return { config: { ...config, enabled: knownOnly(config.enabled) }, stored: true };
    }
  } catch {
    // JSON abîmé
  }
  return { config: defaults, stored: false };
}

/**
 * Le métier des clients qu'on cherche : types d'établissements, questions posées à leur propos, champs en plus
 * dans leur fiche. Le noyau n'en connaît aucun : les modules allumés les décrivent dans leur manifeste. Sans eux, il reste
 * un seul type, « Entreprise ».
 *
 * Lu par le serveur et par l'interface, qui donnent chacun leur façon de le savoir (`provideTrade`).
 */
import { quoted, tr, trServer } from './i18n.js';

/** Ce qu'une fiche peut porter en plus : ses salles et leurs tarifs, ses horaires, ce qu'il y a sur place */
export const RECORD_SECTIONS = ['rooms', 'hours', 'on-site'] as const;
export type RecordSection = (typeof RECORD_SECTIONS)[number];

/** Un type d'établissement. L'identifiant est gardé dans la base : il ne change plus une fois publié. */
export interface LeadKind {
  id: string;
  /** « Studio » */
  label: string;
  /** « Studios » */
  plural: string;
  /** Pour l'IA : comment le reconnaître, en une ligne */
  about: string;
  /** Proposé d'office quand on n'en sait rien. Le premier type, si aucun ne le dit. */
  usual?: boolean;
  /** Quand on connaît sa capacité : « lieu de {seats} places » */
  sized?: string;
  /** Première phrase au téléphone, avec {name} : son nom */
  opening?: string;
  /** Mots qui le désignent dans la recherche de clients, en minuscules et sans accent : expression régulière */
  words?: { fr: string; en: string };
  /** Parties de la fiche qui ont un sens pour lui : affichées, et lues par l'IA sur son site */
  sections?: readonly RecordSection[];
  /** Écrit dans les réglages, pas par un module : on peut encore chercher autre chose */
  own?: boolean;
}

/** Clé d'un champ dans la fiche : `<module>.<champ>` */
export type RecordFieldValue = string | number | boolean | null;
export const RECORD_FIELD_TYPES = ['text', 'long-text', 'number', 'boolean', 'choice'] as const;

/** Un champ de plus dans la fiche : affiché, modifiable, enregistré, et rempli par l'IA si `ask` est écrit */
export interface RecordField {
  /** Lettres, chiffres et _ ; ne change plus une fois publiée */
  key: string;
  label: string;
  type: (typeof RECORD_FIELD_TYPES)[number];
  /** « m² », « couverts »… après un nombre */
  unit?: string;
  /** Pour `choice` */
  choices?: readonly string[];
  /** Ce que l'IA doit chercher sur son site. Absent : on le remplit à la main. */
  ask?: string;
}
export interface RecordFieldGroup {
  moduleId: string;
  name: string;
  fields: readonly RecordField[];
}
export const recordFieldKey = (moduleId: string, field: Pick<RecordField, 'key'>): string =>
  `${moduleId}.${field.key}`;

/** Une chose à trouver sur chaque candidat d'une recherche */
export interface SearchColumn {
  key: string;
  label: string;
  description: string;
  /** Toujours demandée, et impossible à retirer. Sinon elle s'ajoute seulement si rien ne la demande déjà (`matches`). */
  always?: boolean;
  /** Seulement pour ces types ; tous s'il est absent */
  kinds?: readonly string[];
  /** Expression régulière : une colonne dont la clé ou le nom y répond dit la même chose. Mise en tête de la carte. */
  matches?: string;
}

/** Ce que veut dire « c'est bien le genre de client qu'on cherche », vérifié pour chaque candidat */
export interface SearchFit {
  /** Critère gardé avec les résultats, relu tel quel : il ne change plus une fois publié */
  label: string;
  description: string;
  /** « Loue des salles ou prend des réservations » */
  short: string;
  no: string;
  unclear: string;
  /** Quoi faire quand on n'est pas sûr */
  check: string;
  /** Ce n'est aucun des types */
  outOfScope: string;
}

/** Un établissement d'une base ouverte écarté d'office : un de ces mots est dans son nom */
export interface SearchExclusion {
  /** Seulement pour ce type ; tous s'il est absent */
  kind?: string;
  words: readonly string[];
  /** « Studio de radio ou de télévision » */
  reason: string;
}

export interface Trade {
  kinds: readonly LeadKind[];
  columns: readonly SearchColumn[];
  fit: SearchFit | null;
  /** Demandes proposées dans Trouver ; la première montre comment écrire la sienne */
  examples: readonly string[];
  recordFields: readonly RecordFieldGroup[];
}
export const NO_TRADE: Trade = {
  kinds: [],
  columns: [],
  fit: null,
  examples: [],
  recordFields: [],
};

let read: () => Trade = () => NO_TRADE;
/** Appelé une fois de chaque côté ; relu à chaque usage, donc un module allumé compte tout de suite */
export function provideTrade(next: () => Trade): void {
  read = next;
}
export const trade = (): Trade => read();

/* ---- Types ---------------------------------------------------------------------------------------------------------- */

const ANY: LeadKind = {
  id: 'business',
  label: 'Entreprise',
  plural: 'Entreprises',
  about: 'toute entreprise',
  usual: true,
};
/** Une recherche qui vise tous les types à la fois */
export const EVERY_KIND = 'both';
/** Un candidat qui n'est d'aucun type */
export const OTHER_KIND = 'other';

/** Jamais vide. « Entreprise » reste tant qu'aucun module ne décrit un métier : tes propres types ne limitent rien. */
export function leadKinds(): readonly LeadKind[] {
  const { kinds } = trade();
  return kinds.some(({ own }) => !own) ? kinds : [...kinds, ANY];
}
export const usualKind = (): LeadKind => leadKinds().find(({ usual }) => usual) ?? leadKinds()[0]!;
/** Pour choisir : le plus courant d'abord */
export const kindChoices = (): LeadKind[] =>
  [...leadKinds()].sort((a, b) => Number(!!b.usual) - Number(!!a.usual));
/** Début de l'identifiant d'un type écrit dans les réglages : jamais celui d'un module */
export const OWN_KIND_PREFIX = 'my-';
/** Undefined si son module est éteint */
export const leadKind = (id: string | null | undefined): LeadKind | undefined =>
  leadKinds().find((kind) => kind.id === id);

/** Les parties de la fiche d'un client de ce type ; sans type noté, celles du plus courant */
export const sectionsOf = (id: string | null | undefined): readonly RecordSection[] =>
  (id ? leadKind(id) : usualKind())?.sections ?? [];

/** Un type supprimé : son nom se lit encore dans son identifiant */
const removedKind = (id: string): string =>
  id.startsWith(OWN_KIND_PREFIX) ? id.slice(OWN_KIND_PREFIX.length).replaceAll('-', ' ') : id;
/** « Studio » ; l'identifiant, à défaut, pour ne pas cacher ce qui est noté */
export const kindLabel = (id: string): string => trServer(leadKind(id)?.label ?? removedKind(id));
export const kindPlural = (id: string): string => trServer(leadKind(id)?.plural ?? removedKind(id));
/** « Studios et lieux » */
export function allKindsLabel(): string {
  const [first, ...rest] = leadKinds().map(({ plural }) => trServer(plural));
  return rest.reduce(
    (text, plural) => tr('{list} et {last}', { list: text, last: plural.toLowerCase() }),
    first!,
  );
}
export const kindsLabel = (id: string): string =>
  id === EVERY_KIND ? allKindsLabel() : kindPlural(id);

/* ---- Recherche ------------------------------------------------------------------------------------------------------- */

/** Textes du critère quand aucun module n'en décrit un */
const ANY_FIT: SearchFit = {
  label: 'Correspond au type d’entreprise cherché',
  description: 'Son activité est bien celle de ta demande.',
  short: 'Le bon type d’entreprise',
  no: 'Pas le type d’entreprise cherché',
  unclear: 'Pas sûr que ce soit le bon type d’entreprise',
  check: 'Regarde sur son site ce qu’elle fait vraiment.',
  outOfScope: 'Hors cible : ce n’est pas le type d’entreprise cherché',
};
const ANY_EXAMPLES = [
  'Des restaurants autour de Lyon qui font traiteur, avec au moins 40 couverts',
  'Des garages indépendants à Nantes',
  'Des cabinets d’architectes à Paris',
];
export const searchExamples = (): string[] =>
  (trade().examples.length ? trade().examples : ANY_EXAMPLES).map((text) => trServer(text));
export const searchFit = (): SearchFit => trade().fit ?? ANY_FIT;
/** Celui d'aujourd'hui, et celui d'avant si un module a été allumé ou éteint depuis */
export const knownFits = (): SearchFit[] => [...(trade().fit ? [trade().fit!] : []), ANY_FIT];

/* ---- Champs de la fiche ----------------------------------------------------------------------------------------------- */

/** « 40 couverts », « Oui » : vide si on ne sait pas */
export function recordFieldText(field: RecordField, value: RecordFieldValue | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'boolean') return value ? tr('Oui') : tr('Non');
  return field.unit ? `${value} ${trServer(field.unit)}` : String(value);
}
/** Ce qu'un champ accepte ; null pour tout le reste */
export function cleanFieldValue(field: RecordField, value: unknown): RecordFieldValue {
  switch (field.type) {
    case 'boolean':
      return typeof value === 'boolean' ? value : null;
    case 'number':
      return typeof value === 'number' && Number.isFinite(value) ? value : null;
    case 'choice':
      return typeof value === 'string' && field.choices?.includes(value) ? value : null;
    default:
      return typeof value === 'string'
        ? value.trim().slice(0, field.type === 'text' ? 300 : 2000) || null
        : null;
  }
}

/** Refus de charger un manifeste mal écrit : dit au démarrage, dans Réglages → Modules */
export function tradeProblem({ kinds, recordFields }: Pick<Trade, 'kinds' | 'recordFields'>) {
  const ids = kinds.map(({ id }) => id);
  const reserved = ids.find((id) => id === EVERY_KIND || id === OTHER_KIND);
  if (reserved) return `Le type ${quoted(reserved)} est réservé.`;
  for (const { fields } of recordFields)
    for (const { key, type, choices } of fields) {
      if (!/^[a-zA-Z][a-zA-Z0-9_]{0,22}$/.test(key))
        return `Champ ${quoted(key)} : lettres, chiffres et _, 23 au plus.`;
      if (type === 'choice' && !choices?.length) return `Champ ${quoted(key)} : aucun choix.`;
    }
  return null;
}

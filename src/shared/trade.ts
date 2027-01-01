/**
 * The trade of the clients we look for: types of businesses, questions asked about them, extra fields in their record.
 * The core knows none: enabled modules describe them in their manifest. Without them, a single type remains,
 * “Business”.
 *
 * Read by the server and by the interface, which each provide their own way of knowing it (`provideTrade`).
 */
import { quoted, tr, trServer } from './i18n.js';

/** What a record can additionally hold: its rooms and their rates, its opening hours, what is available on site */
export const RECORD_SECTIONS = ['rooms', 'hours', 'on-site'] as const;
export type RecordSection = (typeof RECORD_SECTIONS)[number];

/** A type of business. The identifier is kept in the database: it no longer changes once published. */
export interface LeadKind {
  id: string;
  /** “Studio” */
  label: string;
  /** “Studios” */
  plural: string;
  /** For the AI: how to recognize it, in one line */
  about: string;
  /** Suggested by default when nothing is known. The first type, if none says so. */
  usual?: boolean;
  /** When its capacity is known: “{seats}-seat venue” */
  sized?: string;
  /** First sentence on the phone, with {name}: its name */
  opening?: string;
  /** Words that refer to it in the client search, lowercase and without accents: regular expression */
  words?: { fr: string; en: string };
  /** Parts of the record that make sense for it: displayed, and read by the AI on its website */
  sections?: readonly RecordSection[];
  /** Written in the settings, not by a module: something else can still be searched for */
  own?: boolean;
}

/** Key of a field in the record: `<module>.<champ>` */
export type RecordFieldValue = string | number | boolean | null;
export const RECORD_FIELD_TYPES = ['text', 'long-text', 'number', 'boolean', 'choice'] as const;

/** One more field in the record: displayed, editable, saved, and filled in by the AI if `ask` is written */
export interface RecordField {
  /** Letters, digits and _; no longer changes once published */
  key: string;
  label: string;
  type: (typeof RECORD_FIELD_TYPES)[number];
  /** “m²”, “seats”… after a number */
  unit?: string;
  /** For `choice` */
  choices?: readonly string[];
  /** What the AI must look for on its website. Absent: it is filled in by hand. */
  ask?: string;
}
export interface RecordFieldGroup {
  moduleId: string;
  name: string;
  fields: readonly RecordField[];
}
export const recordFieldKey = (moduleId: string, field: Pick<RecordField, 'key'>): string =>
  `${moduleId}.${field.key}`;

/** One thing to find on each candidate of a search */
export interface SearchColumn {
  key: string;
  label: string;
  description: string;
  /**
   * Always requested, and impossible to remove. Otherwise it is only added if nothing already asks for it (`matches`).
   */
  always?: boolean;
  /** Only for these types; all if absent */
  kinds?: readonly string[];
  /** Regular expression: a column whose key or name matches it says the same thing. Put at the top of the card. */
  matches?: string;
}

/** What “this is indeed the kind of client we are looking for” means, checked for each candidate */
export interface SearchFit {
  /** Criterion kept with the results, reread as is: it no longer changes once published */
  label: string;
  description: string;
  /** “Rents rooms or takes bookings” */
  short: string;
  no: string;
  unclear: string;
  /** What to do when unsure */
  check: string;
  /** It is none of the types */
  outOfScope: string;
}

/** A business from an open database discarded by default: one of these words is in its name */
export interface SearchExclusion {
  /** Only for this type; all if absent */
  kind?: string;
  words: readonly string[];
  /** “Radio or television studio” */
  reason: string;
}

export interface Trade {
  kinds: readonly LeadKind[];
  columns: readonly SearchColumn[];
  fit: SearchFit | null;
  /** Requests suggested in Find; the first one shows how to write your own */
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
/** Called once on each side; reread on every use, so an enabled module counts right away */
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
/** A search that targets all types at once */
export const EVERY_KIND = 'both';
/** A candidate of no type */
export const OTHER_KIND = 'other';

/** Never empty. “Business” remains as long as no module describes a trade: your own types limit nothing. */
export function leadKinds(): readonly LeadKind[] {
  const { kinds } = trade();
  return kinds.some(({ own }) => !own) ? kinds : [...kinds, ANY];
}
export const usualKind = (): LeadKind => leadKinds().find(({ usual }) => usual) ?? leadKinds()[0]!;
/** For choosing: the most common first */
export const kindChoices = (): LeadKind[] =>
  [...leadKinds()].sort((a, b) => Number(!!b.usual) - Number(!!a.usual));
/** Start of the identifier of a type written in the settings: never that of a module */
export const OWN_KIND_PREFIX = 'my-';
/** Undefined if its module is disabled */
export const leadKind = (id: string | null | undefined): LeadKind | undefined =>
  leadKinds().find((kind) => kind.id === id);

/** The record parts of a client of this type; with no noted type, those of the most common one */
export const sectionsOf = (id: string | null | undefined): readonly RecordSection[] =>
  (id ? leadKind(id) : usualKind())?.sections ?? [];

/** A deleted type: its name can still be read in its identifier */
const removedKind = (id: string): string =>
  id.startsWith(OWN_KIND_PREFIX) ? id.slice(OWN_KIND_PREFIX.length).replaceAll('-', ' ') : id;
/** “Studio”; the identifier, failing that, so as not to hide what is noted */
export const kindLabel = (id: string): string => trServer(leadKind(id)?.label ?? removedKind(id));
export const kindPlural = (id: string): string => trServer(leadKind(id)?.plural ?? removedKind(id));
/** “Studios and venues” */
export function allKindsLabel(): string {
  const [first, ...rest] = leadKinds().map(({ plural }) => trServer(plural));
  return rest.reduce(
    (text, plural) => tr('{list} et {last}', { list: text, last: plural.toLowerCase() }),
    first!,
  );
}
export const kindsLabel = (id: string): string =>
  id === EVERY_KIND ? allKindsLabel() : kindPlural(id);

/* ---- Search ---------------------------------------------------------------------------------------------------------- */

/** Criterion texts when no module describes one */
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
/** Today's one, and the previous one if a module has been enabled or disabled since */
export const knownFits = (): SearchFit[] => [...(trade().fit ? [trade().fit!] : []), ANY_FIT];

/* ---- Record fields ---------------------------------------------------------------------------------------------------- */

/** “40 seats”, “Yes”: empty if unknown */
export function recordFieldText(field: RecordField, value: RecordFieldValue | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'boolean') return value ? tr('Oui') : tr('Non');
  return field.unit ? `${value} ${trServer(field.unit)}` : String(value);
}
/** What a field accepts; null for everything else */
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

/** Refusal to load a badly written manifest: reported at startup, in Settings → Modules */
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

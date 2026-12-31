/**
 * Un module fait dans l'interface : son nom, ses champs, qui le voit. Rien ici ne s'exécute : c'est une description, que
 * le serveur relit avec le même format qu'elle vienne d'un formulaire, d'un fichier ou de l'IA (server/schema.ts).
 */
import type { SpaceCategory } from '../../../sdk/shared.js';

export const FIELD_TYPES = [
  'text',
  'long_text',
  'number',
  'amount',
  'date',
  'boolean',
  'choice',
  'link',
  'email',
  'phone',
  'client',
  'person',
] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export interface Choice {
  id: string;
  label: string;
  /** Rang dans la palette de l'application */
  color: number;
  /** On ne la propose plus ; ce qui la porte la garde */
  removed?: true;
}

export interface CustomField {
  id: string;
  type: FieldType;
  label: string;
  help?: string;
  required?: true;
  /** Une colonne du tableau */
  listed?: true;
  /** Retiré : ses valeurs restent, pour le jour où on le remet */
  removed?: true;
  /** Seulement pour un choix */
  choices?: Choice[];
}

/** `team` : toute l'équipe voit tout ; `own` : chacun voit ce qu'il a ajouté ou ce qui lui est confié */
export type Access = 'team' | 'own';

export interface Definition {
  name: string;
  /** Une entrée, puis plusieurs : « chantier », « chantiers » */
  singular: string;
  plural: string;
  icon: string;
  category: SpaceCategory;
  access: Access;
  /** Le premier est toujours le nom de l'entrée (`title`) */
  fields: CustomField[];
}

export interface CustomModule extends Definition {
  id: string;
}
/** Pour un administrateur : éteints compris, avec ce qu'ils contiennent */
export interface OwnedModule extends CustomModule {
  enabled: boolean;
  entries: number;
  /** Change à chaque enregistrement : deux personnes ne s'effacent pas l'une l'autre */
  updatedAt: string;
}

/** Lu par l'interface au démarrage */
export interface CustomStatus {
  modules: CustomModule[];
  /** Une clé d'IA est en place, et la personne peut créer un module */
  ai: boolean;
}

export const LIMITS = {
  modules: 50,
  fields: 40,
  /** Champs retirés compris */
  keptFields: 120,
  choices: 30,
  keptChoices: 100,
  entries: 20_000,
  name: 60,
  help: 200,
  text: 300,
  longText: 5_000,
  link: 2_000,
  /** Lignes d'un CSV importé d'un coup */
  importRows: 5_000,
  csv: 5_000_000,
  /** Un modèle partagé, en caractères */
  file: 200_000,
} as const;

/** Un préfixe à elles : jamais le nom d'un module de code */
export const MODULE_ID = /^own-[a-z0-9]{8}$/;
export const TITLE = 'title';
export const FIELD_ID = /^(?:title|f[a-z0-9]{8})$/;
export const CHOICE_ID = /^c[a-z0-9]{8}$/;

/** Gris, bleu, ocre, orange, vert, rouge… : la suite des couleurs proposées, dans la palette des statuts */
const COLORS = [10, 0, 4, 5, 2, 6, 8, 1, 7, 9, 3, 11];
export const colorAt = (index: number): number => COLORS[index % COLORS.length]!;

const LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789';
export function newId(prefix: 'own-' | 'f' | 'c'): string {
  const random = crypto.getRandomValues(new Uint8Array(8));
  return prefix + [...random].map((byte) => LETTERS[byte % LETTERS.length]).join('');
}

export const isKept = ({ removed }: { removed?: true }): boolean => !removed;
export const activeFields = ({ fields }: Pick<Definition, 'fields'>): CustomField[] =>
  fields.filter(isKept);
export const fieldsOf = (definition: Pick<Definition, 'fields'>, type: FieldType): CustomField[] =>
  activeFields(definition).filter((field) => field.type === type);
export const findField = (
  definition: Pick<Definition, 'fields'>,
  id: string,
): CustomField | undefined => activeFields(definition).find((field) => field.id === id);
/** Un client ou une personne : gardés à part, pour suivre les droits et les suppressions */
export const isLinked = ({ type }: Pick<CustomField, 'type'>): boolean =>
  type === 'client' || type === 'person';

/* ---- Changer un module sans rien perdre ------------------------------------------------------------------------------ */

/** Ce qu'un champ rempli peut devenir. Une valeur qui n'y rentre pas fait tout refuser : rien n'est perdu en route. */
const CONVERSIONS: Partial<Record<FieldType, readonly FieldType[]>> = {
  text: ['long_text', 'number', 'amount', 'date', 'choice', 'link', 'email', 'phone'],
  long_text: ['text'],
  number: ['text', 'long_text', 'amount'],
  amount: ['text', 'long_text', 'number'],
  date: ['text', 'long_text'],
  boolean: ['text'],
  choice: ['text', 'long_text'],
  link: ['text', 'long_text'],
  email: ['text', 'long_text'],
  phone: ['text', 'long_text'],
};
export const typesFor = (field: Pick<CustomField, 'id' | 'type'>): FieldType[] =>
  field.id === TITLE ? ['text'] : [field.type, ...(CONVERSIONS[field.type] ?? [])];

export interface Conversion {
  id: string;
  from: FieldType;
}

/**
 * Le module enregistré devient `next`. Un champ ou un choix absent de `next` est seulement retiré : ses valeurs restent
 * dans la base, et il peut revenir.
 */
export function mergeDefinition(
  before: Definition,
  next: Definition,
): { definition: Definition; conversions: Conversion[] } {
  const conversions: Conversion[] = [];
  const fields = next.fields.map((field) => {
    const old = before.fields.find(({ id }) => id === field.id);
    if (!old) return field;
    if (old.type !== field.type) conversions.push({ id: field.id, from: old.type });
    if (field.type !== 'choice' || old.type !== 'choice') return field;
    return { ...field, choices: keepRemoved(old.choices ?? [], field.choices ?? []) };
  });
  return {
    definition: { ...next, fields: keepRemoved(before.fields, fields) },
    conversions,
  };
}
const keepRemoved = <T extends { id: string; removed?: true }>(
  before: readonly T[],
  next: readonly T[],
): T[] => [
  ...next,
  ...before
    .filter(({ id }) => !next.some((one) => one.id === id))
    .map((one) => ({ ...one, removed: true as const })),
];

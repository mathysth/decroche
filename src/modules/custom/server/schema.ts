/**
 * Le seul format d'un module, qu'il vienne du formulaire, d'un fichier partagé ou de l'IA. Tout ce qui n'y est pas est
 * refusé ; aucun texte n'y est du HTML, et rien n'y est du code.
 */
import { BadRequestError, SPACE_CATEGORIES, z } from '../../../sdk/server.js';

import {
  CHOICE_ID,
  FIELD_ID,
  FIELD_TYPES,
  isKept,
  LIMITS,
  newId,
  TITLE,
  type CustomField,
  type Definition,
} from '../shared/definition.js';
import { sameName } from '../shared/values.js';

/** Une balise, ou un caractère invisible */
// eslint-disable-next-line no-control-regex
const NOT_PLAIN = /<[a-z!/?]|[\u0000-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069]/i;
const line = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((text) => !NOT_PLAIN.test(text), 'pas de balise ni de caractère invisible');
const name = line(LIMITS.name).min(1);
const flag = z.boolean().optional();

const ChoiceSchema = z.strictObject({
  id: z.string().regex(CHOICE_ID).optional(),
  label: name,
  color: z.number().int().min(0).max(11),
  removed: flag,
});
const FieldSchema = z.strictObject({
  id: z.string().regex(FIELD_ID).optional(),
  type: z.enum(FIELD_TYPES),
  label: name,
  help: line(LIMITS.help).optional(),
  required: flag,
  listed: flag,
  removed: flag,
  choices: z.array(ChoiceSchema).max(LIMITS.keptChoices).optional(),
});

const only = <K extends string>(key: K, value: boolean | undefined) =>
  value ? ({ [key]: true } as Record<K, true>) : {};
/** Ce qui manque est complété, ce qui est faux n'est pas gardé : la base ne contient qu'une écriture de chaque chose */
function toField(field: z.infer<typeof FieldSchema>, index: number): CustomField {
  const title = index === 0;
  return {
    id: title ? TITLE : (field.id ?? newId('f')),
    type: field.type,
    label: field.label,
    ...(field.help && { help: field.help }),
    ...only('required', title || (field.required && field.type !== 'boolean')),
    ...only('listed', title || field.listed),
    ...only('removed', !title && field.removed),
    ...(field.type === 'choice' && {
      choices: (field.choices ?? []).map(({ id, label, color, removed }) => ({
        id: id ?? newId('c'),
        label,
        color,
        ...only('removed', removed),
      })),
    }),
  };
}

const repeated = (items: readonly { label: string }[]): string | undefined =>
  items.find(({ label }, at) => items.findIndex((one) => sameName(one.label, label)) !== at)?.label;

export const DefinitionSchema = z
  .strictObject({
    name,
    singular: name,
    plural: name,
    icon: z.string().regex(/^[a-z][a-zA-Z]{0,29}$/),
    category: z.enum(SPACE_CATEGORIES),
    access: z.enum(['team', 'own']),
    fields: z.array(FieldSchema).min(1).max(LIMITS.keptFields),
  })
  .transform((input): Definition => ({ ...input, fields: input.fields.map(toField) }))
  .superRefine(({ fields }, context) => {
    const refuse = (message: string) => context.addIssue({ code: 'custom', message });
    const shown = fields.filter(isKept);
    if (fields[0]!.type !== 'text') refuse('le premier champ est le nom, un texte');
    if (shown.length > LIMITS.fields) refuse(`${LIMITS.fields} champs au plus`);
    const twin = repeated(shown);
    if (twin) refuse(`deux champs s’appellent « ${twin} »`);
    if (new Set(fields.map(({ id }) => id)).size !== fields.length)
      refuse('deux champs ont le même identifiant');
    for (const { label, choices = [] } of fields) {
      const offered = choices.filter(isKept);
      if (offered.length > LIMITS.choices) refuse(`« ${label} » : ${LIMITS.choices} choix au plus`);
      const same = repeated(offered);
      if (same) refuse(`« ${label} » propose deux fois « ${same} »`);
      if (new Set(choices.map(({ id }) => id)).size !== choices.length)
        refuse(`« ${label} » a deux choix avec le même identifiant`);
    }
  });

export function parseDefinition(input: unknown, refusal: string): Definition {
  const parsed = DefinitionSchema.safeParse(input);
  if (parsed.success) return parsed.data;
  const { path, code, message } = parsed.error.issues[0]!;
  const reason = code === 'custom' ? message : 'une valeur n’est pas acceptée';
  const where = typeof path[1] === 'number' ? `champ ${path[1] + 1} : ` : '';
  throw new BadRequestError(`${refusal} ${where}${reason}`);
}

/* ---- Un modèle à partager -------------------------------------------------------------------------------------------- */

const FORMAT = 'decroche-module';
const FileSchema = z.strictObject({
  format: z.literal(FORMAT),
  version: z.literal(1),
  module: z.unknown(),
});

/** Le module sans ses entrées, ni ce qu'on en a retiré, ni ses identifiants */
export function toFile({ name, singular, plural, icon, category, access, fields }: Definition) {
  return {
    format: FORMAT,
    version: 1,
    module: {
      name,
      singular,
      plural,
      icon,
      category,
      access,
      fields: fields.filter(isKept).map(({ id: _, removed: __, choices, ...field }) => ({
        ...field,
        ...(choices && {
          choices: choices.filter(isKept).map(({ label, color }) => ({ label, color })),
        }),
      })),
    },
  };
}

/** Un fichier reçu n'est pas de confiance : taille, forme, puis des identifiants neufs */
export function fromFile(input: unknown): Definition {
  if (JSON.stringify(input ?? null).length > LIMITS.file)
    throw new BadRequestError('Ce fichier est trop lourd pour un modèle de module.');
  const file = FileSchema.safeParse(input);
  if (!file.success) throw new BadRequestError('Ce fichier n’est pas un modèle de module.');
  const definition = parseDefinition(file.data.module, 'Ce modèle de module est abîmé :');
  return {
    ...definition,
    fields: definition.fields.map((field, index) => ({
      ...field,
      id: index ? newId('f') : TITLE,
      ...(field.choices && {
        choices: field.choices.map((choice) => ({ ...choice, id: newId('c') })),
      }),
    })),
  };
}

/**
 * Schéma de la fiche d'un établissement : sortie structurée de Claude (extraction) et corrections de l'interface.
 * Contraintes de longueur et de bornes vérifiées ici (le SDK les retire du schéma envoyé à l'API).
 */
import { z } from 'zod';

import type { LeadRecord } from '../../../shared/types.js';
import { leadKinds, recordFieldKey, trade, type RecordField } from '../../../shared/trade.js';
import { recordExtractors } from '../../modules/registry.js';

export const PriceSchema = z.object({
  label: z.string().min(1).max(80),
  durationMin: z.number().int().min(5).max(1440).nullable(),
  priceCents: z.number().int().min(0).max(10_000_000),
});

export const RoomSchema = z.object({
  name: z.string().min(1).max(80),
  capacity: z.number().int().min(1).max(100_000).nullable(),
  surfaceM2: z.number().int().min(1).max(100_000).nullable(),
  equipment: z.array(z.string().min(1).max(80)).max(50),
  prices: z.array(PriceSchema).max(20),
  photoUrls: z.array(z.string()).max(5),
});

export const OpeningSlotSchema = z
  .object({
    weekday: z.number().int().min(0).max(6),
    startMin: z.number().int().min(0).max(1440),
    endMin: z.number().int().min(1).max(1920),
  })
  .refine((slot) => slot.endMin > slot.startMin, { message: 'Fin avant le début' });

export const LeadRecordSchema = z.object({
  activity: z.string().max(40).nullable(),
  name: z.string().max(80).nullable(),
  description: z.string().max(2000).nullable(),
  address: z.string().max(300).nullable(),
  city: z.string().max(120).nullable(),
  country: z.string().length(2).nullable(),
  phones: z.array(z.string().max(30)).max(5),
  emails: z.array(z.string().max(254)).max(5),
  contactName: z.string().max(120).nullable(),
  siret: z.string().max(20).nullable(),
  legalName: z.string().max(120).nullable(),
  instagram: z.string().max(300).nullable(),
  website: z.string().max(300).nullable(),
  amenities: z.array(z.string().max(60)).max(100).optional(),
  smoking: z.string().max(40).nullable().optional(),
  rooms: z.array(RoomSchema).max(20),
  openingHours: z.array(OpeningSlotSchema).max(50),
  studioPhotoUrls: z.array(z.string()).max(10),
  custom: z
    .record(z.string().max(70), z.union([z.string().max(2000), z.number(), z.boolean(), z.null()]))
    .refine((custom) => Object.keys(custom).length <= 200, { message: 'Trop de champs' })
    .optional(),
  confidence: z.number().min(0).max(1),
  notes: z.array(z.string().max(500)).max(30),
}) satisfies z.ZodType<LeadRecord>;

/**
 * Schéma envoyé à Claude : le même, sans refine (non exprimable en JSON Schema) ni bornes strictes qui feraient
 * rejeter une réponse presque bonne ; la fiche est ensuite nettoyée (postprocess.ts) puis validée par LeadRecordSchema.
 */
export const CoreExtractionSchema = z.object({
  name: z.string().nullable(),
  description: z
    .string()
    .nullable()
    .describe('2 à 4 phrases factuelles en français, sans superlatifs inventés'),
  address: z.string().nullable().describe('Rue et code postal'),
  city: z.string().nullable(),
  country: z.string().nullable().describe('Code ISO 3166-1 alpha-2 (FR, BE, CH…)'),
  phones: z.array(z.string()),
  emails: z.array(z.string()),
  contactName: z
    .string()
    .nullable()
    .describe('Prénom et nom du gérant ou du contact, s’il est nommé'),
  siret: z.string().nullable().describe('SIRET (14 chiffres) ou SIREN (9 chiffres) tel qu’écrit'),
  legalName: z.string().nullable(),
  instagram: z.string().nullable(),
  website: z.string().nullable(),
  studioPhotoUrls: z
    .array(z.string())
    .describe('Jusqu’à 10 URL prises dans la liste des photos candidates'),
  confidence: z.number().describe('Confiance globale de 0 à 1'),
  notes: z
    .array(z.string())
    .describe('Données manquantes, incertaines ou contradictoires, en français'),
});

export type CoreExtraction = z.infer<typeof CoreExtractionSchema>;
/** Ce que l'IA renvoie : le noyau, puis ce que les modules demandent (lu par chacun dans son `clean`) */
export type ExtractionOutput = CoreExtraction & {
  activity: string;
  custom?: Record<string, unknown>;
} & Record<string, unknown>;

/** Champs des modules que l'IA doit remplir */
export const askedFields = (): { id: string; field: RecordField }[] =>
  trade().recordFields.flatMap(({ moduleId, fields }) =>
    fields
      .filter(({ ask }) => ask)
      .map((field) => ({ id: recordFieldKey(moduleId, field), field })),
  );

function fieldSchema({ type, choices, ask }: RecordField): z.ZodType {
  const value =
    type === 'number'
      ? z.number()
      : type === 'boolean'
        ? z.boolean()
        : type === 'choice'
          ? z.enum([...(choices ?? [])] as [string, ...string[]])
          : z.string();
  return value.nullable().describe(ask ?? '');
}

/** Construit à chaque lecture : il dépend des modules allumés */
export function extractionSchema(): z.ZodType<ExtractionOutput> {
  const kinds = leadKinds();
  const fields = askedFields();
  return CoreExtractionSchema.extend({
    activity: z
      .enum(kinds.map(({ id }) => id) as [string, ...string[]])
      .describe(kinds.map(({ id, about }) => `${id} : ${about}`).join(' ; ')),
    ...Object.assign({}, ...recordExtractors().map(({ schema }) => schema)),
    ...(fields.length
      ? {
          custom: z
            .object(Object.fromEntries(fields.map(({ id, field }) => [id, fieldSchema(field)])))
            .describe('null pour tout ce que le site ne dit pas'),
        }
      : {}),
  }) as unknown as z.ZodType<ExtractionOutput>;
}

/**
 * Schema of a business's record: Claude's structured output (extraction) and corrections from the interface. Length and
 * bound constraints are checked here (the SDK removes them from the schema sent to the API).
 */
import { z } from 'zod';

import type { LeadRecord } from '../../../shared/types.js';
import { leadKinds, recordFieldKey, trade, type RecordField } from '../../../shared/trade.js';
import { sectionShapes } from './sections.js';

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
  .refine((slot) => slot.endMin > slot.startMin, { message: 'End before start' });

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
    .refine((custom) => Object.keys(custom).length <= 200, { message: 'Too many fields' })
    .optional(),
  confidence: z.number().min(0).max(1),
  notes: z.array(z.string().max(500)).max(30),
}) satisfies z.ZodType<LeadRecord>;

/**
 * Schema sent to Claude: the same one, without refine (not expressible in JSON Schema) or strict bounds that would
 * reject an almost good response; the record is then cleaned up (postprocess.ts) and validated by LeadRecordSchema.
 */
export const CoreExtractionSchema = z.object({
  name: z.string().nullable(),
  description: z
    .string()
    .nullable()
    .describe("2 to 4 factual sentences in the user's language, without made-up superlatives"),
  address: z.string().nullable().describe('Street and postcode'),
  city: z.string().nullable(),
  country: z.string().nullable().describe('Code ISO 3166-1 alpha-2 (FR, BE, CH…)'),
  phones: z.array(z.string()),
  emails: z.array(z.string()),
  contactName: z
    .string()
    .nullable()
    .describe('First and last name of the manager or contact, if named'),
  siret: z.string().nullable().describe('SIRET (14 digits) or SIREN (9 digits) as written'),
  legalName: z.string().nullable(),
  instagram: z.string().nullable(),
  website: z.string().nullable(),
  studioPhotoUrls: z
    .array(z.string())
    .describe('Up to 10 URLs taken from the list of candidate photos'),
  confidence: z.number().describe('Overall confidence from 0 to 1'),
  notes: z
    .array(z.string())
    .describe("Missing, uncertain or contradictory data, in the user's language"),
});

export type CoreExtraction = z.infer<typeof CoreExtractionSchema>;
/** What the AI returns: the core, then what the types ask for (sections.ts) */
export type ExtractionOutput = CoreExtraction & {
  activity: string;
  custom?: Record<string, unknown>;
} & Record<string, unknown>;

/** Module fields the AI must fill in */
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

/** Built on every read: it depends on the enabled modules */
export function extractionSchema(): z.ZodType<ExtractionOutput> {
  const kinds = leadKinds();
  const fields = askedFields();
  return CoreExtractionSchema.extend({
    activity: z
      .enum(kinds.map(({ id }) => id) as [string, ...string[]])
      .describe(kinds.map(({ id, about }) => `${id}: ${about}`).join('; ')),
    ...sectionShapes(),
    ...(fields.length
      ? {
          custom: z
            .object(Object.fromEntries(fields.map(({ id, field }) => [id, fieldSchema(field)])))
            .describe('null for anything the website doesn’t say'),
        }
      : {}),
  }) as unknown as z.ZodType<ExtractionOutput>;
}

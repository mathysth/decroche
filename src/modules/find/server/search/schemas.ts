/**
 * Schemas of the three stages: plan (structured output), candidates and verification (inputs of the submit_* tools, as
 * strict hand-written JSON Schema, then revalidated with zod).
 */
import type Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';

import { EVERY_KIND, leadKinds, OTHER_KIND } from '../../../../sdk/server.js';

const kindIds = (): string[] => leadKinds().map(({ id }) => id);
/** “studio: studio de musique… ; venue: …” */
const aboutKinds = (): string =>
  leadKinds()
    .map(({ id, about }) => `${id}: ${about}`)
    .join('; ');

// --- Plan (structuredCall) -------------------------------------------------------------------------------------------

/** Built on each call: the types come from the enabled modules */
export const planOutputSchema = () =>
  z.object({
    entityType: z
      .enum([EVERY_KIND, ...kindIds()])
      .describe(`${aboutKinds()}; ${EVERY_KIND}: any of these kinds`),
    geography: z.string(),
    countries: z.array(z.string()),
    criteria: z.array(z.string()),
    enrichments: z.array(z.object({ key: z.string(), label: z.string(), description: z.string() })),
    searchQueries: z.array(z.string()),
    terms: z.object({
      words: z.array(z.string()),
      osm: z.array(z.string()),
      naf: z.array(z.string()),
      overture: z.array(z.string()),
    }),
  });

/** The cleaned-up request, and what would make it more precise */
export const ImprovedRequestSchema = z.object({
  prompt: z.string(),
  missing: z.array(z.string()),
});

// --- Candidates (submit_candidates) --------------------------------------------------------------------------------

const nullableString = { type: ['string', 'null'] } as const;
const stringList = { type: 'array', items: { type: 'string' } } as const;

export const SUBMIT_CANDIDATES_TOOL = {
  name: 'submit_candidates',
  description:
    'Returns the list of businesses found. Call it only once, when the search is finished.',
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    required: ['candidates'],
    properties: {
      candidates: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['name', 'website', 'city', 'country', 'sourceUrls', 'whyRelevant'],
          properties: {
            name: { type: 'string', description: 'Trading name' },
            website: {
              ...nullableString,
              description:
                'Official website (or Facebook / Instagram page if it is their only presence)',
            },
            city: nullableString,
            country: { ...nullableString, description: 'Code ISO 3166-1 alpha-2' },
            sourceUrls: { ...stringList, description: 'Pages where the business was seen' },
            whyRelevant: { type: 'string', description: "One sentence in the user's language" },
          },
        },
      },
    },
  } satisfies Anthropic.Tool.InputSchema,
};

export const CandidatesSchema = z.object({
  candidates: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(200),
        website: z.string().max(500).nullable(),
        city: z.string().max(200).nullable(),
        country: z.string().max(10).nullable(),
        sourceUrls: z.array(z.string().max(1000)).max(20),
        whyRelevant: z.string().max(1000),
      }),
    )
    .max(50),
});
export type DiscoveredCandidate = z.infer<typeof CandidatesSchema>['candidates'][number];

// --- Verification (submit_verification) ------------------------------------------------------------------------------

export const CONTACT_FIELDS = [
  'website',
  'phone',
  'email',
  'instagram',
  'googleMapsUrl',
  'city',
  'country',
  'siret',
] as const;
export type ContactField = (typeof CONTACT_FIELDS)[number];

export const submitVerificationTool = () => ({
  name: 'submit_verification',
  description:
    'Returns the verification of the client: verdict per criterion, sourced contact details, columns, score. Call it only once.',
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    required: ['entityType', 'criteria', 'contact', 'enrichments', 'fitScore', 'fitReason'],
    properties: {
      entityType: {
        type: 'string',
        enum: [...kindIds(), OTHER_KIND],
        description: `${aboutKinds()}; ${OTHER_KIND}: none of these kinds`,
      },
      criteria: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['criterion', 'verdict', 'evidence', 'sources'],
          properties: {
            criterion: { type: 'string' },
            verdict: { type: 'string', enum: ['yes', 'no', 'unclear'] },
            evidence: { type: 'string', description: "Short evidence, in the user's language" },
            sources: stringList,
          },
        },
      },
      // List of only the contact details found, with no null values: the API rejects more than 16 “union” (nullable)
      // fields in a strict schema; 8 contact details × nullable (value, source) exceeded the limit
      contact: {
        type: 'array',
        description:
          'Only the contact details found on a page you read; don’t list the missing ones',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['field', 'value', 'source'],
          properties: {
            field: { type: 'string', enum: [...CONTACT_FIELDS] },
            value: { type: 'string' },
            source: {
              type: 'string',
              description: 'URL of the page you read that shows this value',
            },
          },
        },
      },
      enrichments: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['key', 'value', 'sources'],
          properties: {
            key: { type: 'string' },
            value: {
              type: 'string',
              description: 'Empty string if the information can’t be found',
            },
            sources: stringList,
          },
        },
      },
      fitScore: { type: 'integer', description: 'From 0 to 100' },
      fitReason: { type: 'string', description: "One or two sentences in the user's language" },
    },
  } satisfies Anthropic.Tool.InputSchema,
});

interface SourcedValue {
  value: string | null;
  source: string | null;
}

export const VerificationSchema = z.object({
  entityType: z.string().transform((value) => (kindIds().includes(value) ? value : OTHER_KIND)),
  criteria: z
    .array(
      z.object({
        criterion: z.string().max(500),
        verdict: z.enum(['yes', 'no', 'unclear']),
        evidence: z.string().max(2000),
        sources: z.array(z.string().max(1000)).max(20),
      }),
    )
    .max(20),
  // Received as a list (see submitVerificationTool), returned in the previous shape: every contact detail, null if
  // absent
  contact: z
    .array(
      z.object({
        field: z.enum(CONTACT_FIELDS),
        value: z.string().max(1000),
        source: z.string().max(1000),
      }),
    )
    .max(40)
    .transform((entries) => {
      const contact = Object.fromEntries(
        CONTACT_FIELDS.map((field) => [field, { value: null, source: null }]),
      ) as Record<ContactField, SourcedValue>;
      for (const { field, value, source } of entries) {
        if (!value.trim() || contact[field].value !== null) continue;
        contact[field] = { value: value.trim(), source: source.trim() || null };
      }
      return contact;
    }),
  enrichments: z
    .array(
      z.object({
        key: z.string().max(60),
        value: z
          .string()
          .max(1000)
          .nullable()
          .transform((value) => (value?.trim() ? value.trim() : null)),
        sources: z.array(z.string().max(1000)).max(20),
      }),
    )
    .max(20),
  fitScore: z.number(),
  fitReason: z.string().max(2000),
});
export type Verification = z.infer<typeof VerificationSchema>;

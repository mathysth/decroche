/**
 * Schémas des trois étapes : plan (sortie structurée), candidats et vérification (entrées des outils submit_*, en JSON
 * Schema strict écrit à la main, puis revalidées avec zod).
 */
import type Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';

import { EVERY_KIND, leadKinds, OTHER_KIND } from '../../../../sdk/server.js';

const kindIds = (): string[] => leadKinds().map(({ id }) => id);
/** « studio : studio de musique… ; venue : … » */
const aboutKinds = (): string =>
  leadKinds()
    .map(({ id, about }) => `${id}: ${about}`)
    .join('; ');

// --- Plan (structuredCall) -------------------------------------------------------------------------------------------

/** Construit à chaque appel : les types viennent des modules allumés */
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

/** La demande remise au propre, et ce qui la rendrait plus précise */
export const ImprovedRequestSchema = z.object({
  prompt: z.string(),
  missing: z.array(z.string()),
});

// --- Candidats (submit_candidates) ---------------------------------------------------------------------------------

const nullableString = { type: ['string', 'null'] } as const;
const stringList = { type: 'array', items: { type: 'string' } } as const;

export const SUBMIT_CANDIDATES_TOOL = {
  name: 'submit_candidates',
  description:
    'Rend la liste des établissements trouvés. À appeler une seule fois, quand la recherche est terminée.',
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
            name: { type: 'string', description: 'Nom commercial' },
            website: {
              ...nullableString,
              description:
                'Site officiel (ou page Facebook / Instagram si c’est la seule présence)',
            },
            city: nullableString,
            country: { ...nullableString, description: 'Code ISO 3166-1 alpha-2' },
            sourceUrls: { ...stringList, description: 'Pages où l’établissement a été vu' },
            whyRelevant: { type: 'string', description: 'Une phrase en français' },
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

// --- Vérification (submit_verification) ------------------------------------------------------------------------------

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
    'Rend la vérification du prospect : verdict par critère, coordonnées sourcées, colonnes, score. À appeler une seule fois.',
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
            evidence: { type: 'string', description: 'Preuve courte, en français' },
            sources: stringList,
          },
        },
      },
      // Liste des seules coordonnées trouvées, sans valeur nulle : l'API refuse plus de 16 champs « union » (nullable)
      // dans un schéma strict ; 8 coordonnées × (valeur, source) nullables dépassaient la limite
      contact: {
        type: 'array',
        description:
          'Uniquement les coordonnées trouvées sur une page lue ; ne liste pas celles qui manquent',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['field', 'value', 'source'],
          properties: {
            field: { type: 'string', enum: [...CONTACT_FIELDS] },
            value: { type: 'string' },
            source: { type: 'string', description: 'URL de la page lue qui montre cette valeur' },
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
            value: { type: 'string', description: 'Chaîne vide si l’information est introuvable' },
            sources: stringList,
          },
        },
      },
      fitScore: { type: 'integer', description: 'De 0 à 100' },
      fitReason: { type: 'string', description: 'Une ou deux phrases en français' },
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
  // Reçu en liste (voir submitVerificationTool), rendu sous la forme d'avant : chaque coordonnée, null si absente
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

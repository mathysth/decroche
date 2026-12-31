/**
 * Extraction de la fiche d'un établissement à partir des pages collectées, avec Claude Haiku (modèle configurable).
 */
import type { CollectionSummary, LeadRecord } from '../../../shared/types.js';
import { modelFor, structuredCall } from '../ai/index.js';
import { systemPrompt } from '../ai-instructions/index.js';
import { postprocessExtraction } from './postprocess.js';
import { extractionSchema } from './schema.js';
import { sectionRules } from './sections.js';

export interface ExtractionInput {
  leadId: number;
  hints: {
    name: string | null;
    website: string | null;
    email: string | null;
    phone: string | null;
    city: string | null;
    notes: string | null;
  };
  pages: { url: string; title: string | null; text: string }[];
  collection: CollectionSummary;
  jsonLd: unknown[];
}

function buildUserMessage(input: ExtractionInput): string {
  const { hints, collection } = input;
  const hintLines = Object.entries(hints)
    .filter(([, value]) => value)
    .map(([key, value]) => `- ${key} : ${value}`);
  const photos = collection.photos.map((photo, index) => {
    const size = photo.width && photo.height ? ` ${photo.width}×${photo.height}` : '';
    return `${index + 1}. ${photo.url} [${photo.source}${size}]${photo.alt ? ` alt="${photo.alt}"` : ''}`;
  });
  const jsonLd = input.jsonLd.length > 0 ? JSON.stringify(input.jsonLd).slice(0, 6000) : 'aucun';
  const pages = input.pages.map(
    (page) => `### ${page.url}${page.title ? ` — ${page.title}` : ''}\n${page.text}`,
  );
  return [
    '## Informations connues avant la collecte (fichier importé, à confirmer par le site)',
    hintLines.length > 0 ? hintLines.join('\n') : 'aucune',
    '## Liens mailto: et tel: trouvés',
    `E-mails : ${collection.emails.join(', ') || 'aucun'}`,
    `Téléphones : ${collection.phones.join(', ') || 'aucun'}`,
    '## Données structurées (JSON-LD)',
    jsonLd,
    '## Photos candidates',
    photos.length > 0 ? photos.join('\n') : 'aucune',
    '## Texte des pages',
    pages.join('\n\n'),
  ].join('\n\n');
}

export async function extractRecord(
  input: ExtractionInput,
): Promise<{ record: LeadRecord; costUsd: number }> {
  const { provider, model } = modelFor('extraction');
  const { data, costUsd } = await structuredCall({
    provider,
    model,
    system: [systemPrompt('extraction'), sectionRules()].filter(Boolean).join('\n'),
    user: buildUserMessage(input),
    schema: extractionSchema(),
    leadId: input.leadId,
    purpose: 'extraction',
  });
  const record = postprocessExtraction(
    data,
    input.collection.photos.map((photo) => photo.url),
  );
  return { record, costUsd };
}

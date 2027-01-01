/** A passage of a quote or sales document, suggested by the AI */
import { z } from 'zod';

import { BadRequestError } from '../../routes/http.js';
import { modelFor, structuredCall } from '../ai/index.js';

export async function draftDocumentText(input: {
  /** What needs to be written, told to the AI: “Client's terms and obligations” */
  section: string;
  /** In characters */
  limit: number;
  instructions: string;
  current: string;
  context: string;
}): Promise<{ text: string }> {
  const { section, limit, instructions, current, context } = input;
  const { data } = await structuredCall({
    ...modelFor('writing'),
    system: [
      'Write only the requested section, for a sales document, in the language of the instructions.',
      'Preserve the facts given, especially quantities, deadlines and commitments.',
      'Do not invent any obligation, legal clause, penalty, amount, date or feature.',
      'If a detail is missing, leave it out, or write [to be specified], in the language of the text, when it is essential.',
      'Structure the text with short paragraphs, ## headings, and - or numbered lists.',
      'To highlight a passage, use **bold** or _italics_. No HTML and no tables.',
      `The text must not exceed ${limit} characters.`,
    ].join(' '),
    user: JSON.stringify({ field: section, instructions, current, context }),
    schema: z.object({ text: z.string() }),
    leadId: null,
    purpose: 'texts',
    maxTokens: 5000,
  });
  const text = data.text.trim();
  if (!text || text.length > limit)
    throw new BadRequestError(
      'The suggestion is empty or too long. Make your request clearer or shorter.',
    );
  return { text };
}

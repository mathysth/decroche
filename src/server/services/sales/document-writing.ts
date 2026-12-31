/** Un passage d'un devis ou d'un document de vente, proposé par l'IA */
import { z } from 'zod';

import { BadRequestError } from '../../routes/http.js';
import { modelFor, structuredCall } from '../ai/index.js';

export async function draftDocumentText(input: {
  /** Ce qu'il faut écrire, dit à l'IA : « Conditions et obligations du client » */
  section: string;
  /** En caractères */
  limit: number;
  instructions: string;
  current: string;
  context: string;
}): Promise<{ text: string }> {
  const { section, limit, instructions, current, context } = input;
  const { data } = await structuredCall({
    ...modelFor('writing'),
    system: [
      'Rédige uniquement la section demandée, pour un document commercial, dans la langue des consignes.',
      'Préserve les faits donnés, en particulier les quantités, délais et engagements.',
      'N’invente aucune obligation, clause juridique, pénalité, somme, date ou caractéristique.',
      'Si un détail manque, omets-le ou indique [à préciser] quand il est indispensable.',
      'Structure le texte avec des paragraphes courts, des titres ##, des listes - ou numérotées.',
      'Pour mettre en valeur un passage, utilise **gras** ou _italique_. Aucun HTML ni tableau.',
      `Le texte ne doit pas dépasser ${limit} caractères.`,
    ].join(' '),
    user: JSON.stringify({ field: section, instructions, current, context }),
    schema: z.object({ text: z.string() }),
    leadId: null,
    purpose: 'textes',
    maxTokens: 5000,
  });
  const text = data.text.trim();
  if (!text || text.length > limit)
    throw new BadRequestError(
      'La proposition est vide ou trop longue. Précise ou raccourcis ta demande.',
    );
  return { text };
}

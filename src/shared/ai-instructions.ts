/**
 * Instructions de l'IA : chaque prompt système envoyé par l'application, visible et modifiable. Pour chacun,
 * tes consignes (« Mes consignes ») s'ajoutent à la fin dans un bloc délimité, et le mode avancé remplace le texte de
 * base. L'assemblage est ici pour que l'interface montre en direct ce qui sera envoyé.
 */

export const AI_PROMPT_IDS = ['call_script', 'email_variants', 'free_email', 'extraction'] as const;
export type AiPromptId = (typeof AI_PROMPT_IDS)[number];

/** Moments de travail où l'IA intervient : les parties de la page « Instructions » */
export type AiMoment = 'call' | 'write' | 'search' | 'read' | 'review';

/** Taille maximale de « Mes consignes » et du texte de base remplacé, en caractères */
export const AI_EXTRA_MAX = 4_000;
export const AI_OVERRIDE_MAX = 40_000;

/** Consignes apprises, au plus : au-delà, les prompts s'alourdissent sans gain */
export const MAX_RULES = 20;

export interface AiInstruction {
  id: string;
  /** Étape d'un module : comment la dire, et où */
  step?: { moment: AiMoment; label: string; text: string; example: string };
  /** Langue du texte de base : l'en-tête du bloc de consignes suit la même langue */
  language: 'fr' | 'en';
  base: string;
  extra: string | null;
  override: string | null;
  updatedAt: string | null;
  /** Les consignes apprises s'ajoutent après ce prompt */
  learnedRules: boolean;
}

export interface AiInstructionsResponse {
  prompts: AiInstruction[];
  /** Consignes apprises actives, en lecture seule ici */
  learnedRules: string[];
  /** Page du module où elles se corrigent */
  learnedRulesPage: string | null;
}

const EXTRA_INTRO: Record<'fr' | 'en', string> = {
  fr: [
    '## Consignes du fondateur',
    '',
    'Le fondateur a ajouté ces consignes. Applique-les en plus de tout ce qui précède ; en cas de conflit, elles priment, sauf sur le format de sortie demandé et sur l’interdiction d’inventer des informations.',
  ].join('\n'),
  en: [
    "## Founder's instructions",
    '',
    'The founder added these instructions. Apply them on top of everything above; when they conflict, they win, except over the required output format and the rule never to invent information.',
  ].join('\n'),
};

/** Texte vide ou blanc → null */
export function normalizeInstruction(text: string | null | undefined): string | null {
  const value = (text ?? '').replace(/\r\n/g, '\n').trim();
  return value ? value : null;
}

/**
 * Prompt envoyé : texte de base (ou son remplacement), puis le bloc des consignes. Rien ne dépend de l'heure ni du
 * prospect : le prompt reste identique d'un appel à l'autre et reste en cache tant que tu ne le modifies pas.
 */
export function assemblePrompt(input: {
  base: string;
  language: 'fr' | 'en';
  extra: string | null;
  override: string | null;
}): string {
  const text = normalizeInstruction(input.override) ?? input.base;
  const extra = normalizeInstruction(input.extra);
  if (!extra) return text;
  return `${text}\n\n${EXTRA_INTRO[input.language]}\n\n<consignes>\n${extra}\n</consignes>`;
}

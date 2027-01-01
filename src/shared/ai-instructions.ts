/**
 * AI instructions: every system prompt sent by the app, visible and editable. For each one, your instructions (“My
 * instructions”) are added at the end in a delimited block, and advanced mode replaces the base text. The assembly is
 * here so the interface can show live what will be sent.
 */

export const AI_PROMPT_IDS = ['call_script', 'email_variants', 'free_email', 'extraction'] as const;
export type AiPromptId = (typeof AI_PROMPT_IDS)[number];

/** Moments of work where the AI steps in: the sections of the “Instructions” page */
export type AiMoment = 'call' | 'write' | 'search' | 'read' | 'review';

/** Maximum size of “My instructions” and of the replaced base text, in characters */
export const AI_EXTRA_MAX = 4_000;
export const AI_OVERRIDE_MAX = 40_000;

/** Learned instructions, at most: beyond that, prompts get heavier with no gain */
export const MAX_RULES = 20;

export interface AiInstruction {
  id: string;
  /** Step of a module: what to call it, and where */
  step?: { moment: AiMoment; label: string; text: string; example: string };
  /** Language of the base text: the header of the instruction block follows the same language */
  language: 'fr' | 'en';
  base: string;
  extra: string | null;
  override: string | null;
  updatedAt: string | null;
  /** Learned instructions are added after this prompt */
  learnedRules: boolean;
}

export interface AiInstructionsResponse {
  prompts: AiInstruction[];
  /** Active learned instructions, read-only here */
  learnedRules: string[];
  /** Module page where they are corrected */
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

/** Empty or blank text → null */
export function normalizeInstruction(text: string | null | undefined): string | null {
  const value = (text ?? '').replace(/\r\n/g, '\n').trim();
  return value ? value : null;
}

/**
 * Prompt sent: base text (or its replacement), then the instruction block. Nothing depends on the time or the lead: the
 * prompt stays identical from one call to the next and stays cached as long as you don't change it.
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

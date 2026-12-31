/**
 * Instructions de l'IA : tes consignes et le texte de base remplacé de chaque prompt, gardés dans la table
 * settings (clé « aiInstructions.<id> », valeur JSON). Lus à chaque appel : une modification s'applique tout de suite.
 */
import {
  AI_PROMPT_IDS,
  assemblePrompt,
  normalizeInstruction,
  type AiInstruction,
  type AiInstructionsResponse,
  type AiPromptId,
} from '../../../shared/ai-instructions.js';
import { db, nowIso } from '../../db/index.js';
import { businessBlock } from '../../../shared/business-profile.js';
import {
  learnedRules as moduleRules,
  moduleAiStep,
  moduleAiSteps,
  modulePrompt,
} from '../../modules/registry.js';
import type { PromptId } from '../../modules/types.js';
import { businessProfile } from './business.js';
import { AI_PROMPTS } from './registry.js';

const settingKey = (id: string) => `aiInstructions.${id}`;

interface StoredInstruction {
  extra: string | null;
  override: string | null;
  updatedAt: string | null;
}

/** Lecture tolérante : une valeur illisible vaut « rien de modifié » */
export function parseStoredInstruction(value: string | undefined): {
  extra: string | null;
  override: string | null;
} {
  if (!value) return { extra: null, override: null };
  try {
    const parsed = JSON.parse(value) as { extra?: unknown; override?: unknown };
    return {
      extra: typeof parsed.extra === 'string' ? normalizeInstruction(parsed.extra) : null,
      override: typeof parsed.override === 'string' ? normalizeInstruction(parsed.override) : null,
    };
  } catch {
    return { extra: null, override: null };
  }
}

function stored(id: string): StoredInstruction {
  const row = db()
    .prepare('SELECT value, updated_at FROM settings WHERE key = ?')
    .get(settingKey(id)) as { value: string; updated_at: string } | undefined;
  return { ...parseStoredInstruction(row?.value), updatedAt: row?.updated_at ?? null };
}

/**
 * Texte de départ d'une étape : celui d'un module allumé, qui connaît son métier, sinon le texte neutre suivi de « Mon
 * activité ».
 */
export function basePrompt(id: PromptId, neutral: string, language: 'fr' | 'en'): string {
  const own = modulePrompt(id);
  if (own !== undefined) return own;
  return [neutral, businessBlock(businessProfile(), language)].filter(Boolean).join('\n\n');
}

type Definition = Pick<AiInstruction, 'id' | 'language' | 'base' | 'learnedRules' | 'step'>;
/** Étape du noyau ou d'un module */
function definitionOf(id: string): Definition {
  if (id in AI_PROMPTS) return { ...AI_PROMPTS[id as AiPromptId], learnedRules: false };
  const step = moduleAiStep(id);
  if (!step) throw new Error(`Étape de l’IA inconnue : ${id}`);
  const { language, base, learnedRules = false, moment, label, text, example } = step;
  return { id, language, base, learnedRules, step: { moment, label, text, example } };
}
/** Celles qu'on peut régler : les étapes d'un module éteint n'y sont pas */
export const instructionIds = (): string[] => [
  ...AI_PROMPT_IDS,
  ...moduleAiSteps().map(({ id }) => id),
];

const baseOf = ({ id, base, language }: Definition): string => basePrompt(id, base, language);

/** Prompt système à envoyer : texte de base (ou remplacé) et tes consignes ; les consignes apprises s'ajoutent après */
export function systemPrompt(id: string): string {
  const definition = definitionOf(id);
  const { extra, override } = stored(id);
  return assemblePrompt({
    base: baseOf(definition),
    language: definition.language,
    extra,
    override,
  });
}

function instruction(id: string): AiInstruction {
  const definition = definitionOf(id);
  return { ...definition, base: baseOf(definition), ...stored(id) };
}

export function aiInstructionsResponse(): AiInstructionsResponse {
  const rules = moduleRules();
  return {
    prompts: instructionIds().map(instruction),
    learnedRules: rules?.list() ?? [],
    learnedRulesPage: rules?.page ?? null,
  };
}

/** Enregistre tes consignes et le texte remplacé (déjà validés) ; deux valeurs vides effacent la ligne */
export function saveInstruction(
  id: string,
  input: { extra: string | null; override: string | null },
): AiInstruction {
  const extra = normalizeInstruction(input.extra);
  // Un remplacement identique au texte de base n'en est pas un
  const rawOverride = normalizeInstruction(input.override);
  const override = rawOverride === baseOf(definitionOf(id)).trim() ? null : rawOverride;
  if (extra === null && override === null) {
    db().prepare('DELETE FROM settings WHERE key = ?').run(settingKey(id));
  } else {
    db()
      .prepare(
        'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      )
      .run(settingKey(id), JSON.stringify({ extra, override }), nowIso());
  }
  return instruction(id);
}

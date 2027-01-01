/**
 * AI instructions: your instructions and the replaced base text of each prompt, kept in the settings table (key
 * “aiInstructions.<id>”, JSON value). Read on every call: a change applies right away.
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

/** Lenient reading: an unreadable value counts as “nothing changed” */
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
 * Starting text of a step: that of an enabled module, which knows its trade, otherwise the neutral text followed by “My
 * business”.
 */
export function basePrompt(id: PromptId, neutral: string, language: 'fr' | 'en'): string {
  const own = modulePrompt(id);
  if (own !== undefined) return own;
  return [neutral, businessBlock(businessProfile(), language)].filter(Boolean).join('\n\n');
}

type Definition = Pick<AiInstruction, 'id' | 'language' | 'base' | 'learnedRules' | 'step'>;
/** Step of the core or of a module */
function definitionOf(id: string): Definition {
  if (id in AI_PROMPTS) return { ...AI_PROMPTS[id as AiPromptId], learnedRules: false };
  const step = moduleAiStep(id);
  if (!step) throw new Error(`Étape de l’IA inconnue : ${id}`);
  const { language, base, learnedRules = false, moment, label, text, example } = step;
  return { id, language, base, learnedRules, step: { moment, label, text, example } };
}
/** Those that can be configured: the steps of a disabled module are not among them */
export const instructionIds = (): string[] => [
  ...AI_PROMPT_IDS,
  ...moduleAiSteps().map(({ id }) => id),
];

const baseOf = ({ id, base, language }: Definition): string => basePrompt(id, base, language);

/** System prompt to send: base text (or replaced) and your instructions; learned instructions are added after */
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

/** Saves your instructions and the replaced text (already validated); two empty values delete the row */
export function saveInstruction(
  id: string,
  input: { extra: string | null; override: string | null },
): AiInstruction {
  const extra = normalizeInstruction(input.extra);
  // A replacement identical to the base text is not one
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

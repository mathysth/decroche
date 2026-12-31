/**
 * Choix du fournisseur et du modèle de chaque tâche. Les valeurs initiales viennent du .env et restent Claude ;
 * un choix enregistré (table settings, clé « model.<tâche> », JSON) l'emporte. Fonctions pures, testées dans
 * model-choice.spec.ts.
 */
import { z } from 'zod';

import {
  AI_PROVIDERS,
  AI_TASKS,
  type AiProvider,
  type AiTask,
  type ModelChoice,
} from '../../../shared/types.js';

export const MODEL_SETTING_PREFIX = 'model.';

export function modelSettingKey(task: AiTask): string {
  return `${MODEL_SETTING_PREFIX}${task}`;
}

/** Identifiant de modèle : lettres, chiffres et . _ - : / (gpt-6-luna, claude-sonnet-5-5, ft:gpt-…) */
export const ModelChoiceSchema = z.object({
  provider: z.enum(AI_PROVIDERS, { message: 'Fournisseur inconnu' }),
  model: z
    .string({ message: 'Modèle : texte attendu' })
    .trim()
    .min(1, 'Modèle : identifiant attendu')
    .max(100, 'Modèle : 100 caractères au plus')
    .regex(/^[A-Za-z0-9._:/-]+$/, 'Modèle : lettres, chiffres et . _ - : / seulement'),
});

export function encodeModelChoice(choice: ModelChoice): string {
  return JSON.stringify({ provider: choice.provider, model: choice.model.trim() });
}

export function decodeModelChoice(raw: string): ModelChoice | null {
  try {
    const parsed = ModelChoiceSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Choix effectifs : le choix enregistré s'il est lisible, sinon la valeur initiale. Un choix OpenAI enregistré alors que
 * la clé OpenAI a disparu du .env revient à la valeur initiale (Claude) : l'outil continue de marcher.
 */
export function resolveModelChoices(
  stored: Readonly<Record<string, string>>,
  defaults: Readonly<Record<AiTask, ModelChoice>>,
  available: Readonly<Record<AiProvider, boolean>>,
): { values: Record<AiTask, ModelChoice>; stored: AiTask[] } {
  const values = { ...defaults } as Record<AiTask, ModelChoice>;
  const used: AiTask[] = [];
  for (const task of AI_TASKS) {
    const raw = stored[modelSettingKey(task)];
    if (raw === undefined) continue;
    const choice = decodeModelChoice(raw);
    if (!choice || !available[choice.provider]) continue;
    values[task] = choice;
    used.push(task);
  }
  return { values, stored: used };
}

/** Libellé court d'un fournisseur, pour les messages */
export function providerLabel(provider: AiProvider): string {
  return provider === 'openai' ? 'OpenAI' : 'Claude';
}

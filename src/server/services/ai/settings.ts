/**
 * Reading and writing the models per task, in the settings table (keys “model.<tâche>”). Read on every call: a change
 * applies right away, without restarting.
 */
import { like } from 'drizzle-orm';

import {
  AI_TASKS,
  type AiProvider,
  type AiTask,
  type ModelChoice,
  type ModelSettingsResponse,
} from '../../../shared/types.js';
import { config } from '../../config.js';
import { apiKey } from '../secrets/index.js';
import { db, transaction } from '../../db/index.js';
import { settings } from '../../db/schema/index.js';
import { writeSetting } from '../../db/settings.js';
import { webSearchUsd } from '../budget/pricing.js';
import { claudeDefaults, modelCatalog, OPENAI_SUGGESTED } from './catalog.js';
import {
  encodeModelChoice,
  MODEL_SETTING_PREFIX,
  modelSettingKey,
  resolveModelChoices,
} from './model-choice.js';

export function providerAvailability(): Record<AiProvider, boolean> {
  // Claude is always offered (the SDK can find credentials other than ANTHROPIC_API_KEY)
  return { claude: true, openai: Boolean(apiKey('OPENAI_API_KEY')) };
}

function storedModelRows(): Record<string, string> {
  const rows = db()
    .select({ key: settings.key, value: settings.value })
    .from(settings)
    .where(like(settings.key, `${MODEL_SETTING_PREFIX}%`))
    .all();
  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}

export function modelSettingsResponse(): ModelSettingsResponse {
  const defaults = claudeDefaults(config);
  const available = providerAvailability();
  const { values, stored } = resolveModelChoices(storedModelRows(), defaults, available);
  return {
    values,
    defaults,
    stored,
    openaiConfigured: available.openai,
    catalog: modelCatalog(),
    suggested: {
      claude: Object.fromEntries(AI_TASKS.map((task) => [task, defaults[task].model])) as Record<
        AiTask,
        string
      >,
      openai: { ...OPENAI_SUGGESTED },
    },
    webSearchUsd: { claude: webSearchUsd('claude'), openai: webSearchUsd('openai') },
  };
}

/** Effective provider and model of a task */
export function modelFor(task: AiTask): ModelChoice {
  return modelSettingsResponse().values[task];
}

/** Saves the provided choices (already validated); null restores the initial value */
export function saveModelChoices(update: Partial<Record<AiTask, ModelChoice | null>>): void {
  transaction(() => {
    for (const task of AI_TASKS) {
      const value = update[task];
      if (value === undefined) continue;
      writeSetting(modelSettingKey(task), value === null ? null : encodeModelChoice(value));
    }
  });
}

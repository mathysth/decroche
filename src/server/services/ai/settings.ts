/**
 * Lecture et écriture des modèles par tâche, dans la table settings (clés « model.<tâche> »). Lus à chaque
 * appel : un changement s'applique tout de suite, sans redémarrer.
 */
import {
  AI_TASKS,
  type AiProvider,
  type AiTask,
  type ModelChoice,
  type ModelSettingsResponse,
} from '../../../shared/types.js';
import { config } from '../../config.js';
import { apiKey } from '../secrets/index.js';
import { db, nowIso, transaction } from '../../db/index.js';
import { webSearchUsd } from '../budget/pricing.js';
import { claudeDefaults, modelCatalog, OPENAI_SUGGESTED } from './catalog.js';
import {
  encodeModelChoice,
  MODEL_SETTING_PREFIX,
  modelSettingKey,
  resolveModelChoices,
} from './model-choice.js';

export function providerAvailability(): Record<AiProvider, boolean> {
  // Claude reste toujours proposé (le SDK peut trouver d'autres identifiants que ANTHROPIC_API_KEY)
  return { claude: true, openai: Boolean(apiKey('OPENAI_API_KEY')) };
}

function storedModelRows(): Record<string, string> {
  const rows = db()
    .prepare('SELECT key, value FROM settings WHERE key LIKE ?')
    .all(`${MODEL_SETTING_PREFIX}%`) as { key: string; value: string }[];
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

/** Fournisseur et modèle effectifs d'une tâche */
export function modelFor(task: AiTask): ModelChoice {
  return modelSettingsResponse().values[task];
}

/** Enregistre les choix fournis (déjà validés) ; null remet la valeur initiale */
export function saveModelChoices(update: Partial<Record<AiTask, ModelChoice | null>>): void {
  transaction(() => {
    for (const task of AI_TASKS) {
      const value = update[task];
      if (value === undefined) continue;
      if (value === null)
        db().prepare('DELETE FROM settings WHERE key = ?').run(modelSettingKey(task));
      else
        db()
          .prepare(
            'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
          )
          .run(modelSettingKey(task), encodeModelChoice(value), nowIso());
    }
  });
}

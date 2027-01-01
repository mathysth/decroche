<script setup lang="ts">
/** Models and budget: where the month's spending stands, what limits it, then which model does what */
import { computed } from 'vue';

import {
  AI_TASKS,
  type AiTask,
  type AppSettings,
  type ModelChoice,
  type ModelSettingsResponse,
  type ProviderUsageMonth,
  type SettingsResponse,
} from '../../../shared/types';
import { tr } from '../../../shared/i18n';
import { api } from '../../api';
import UiMenu from '../../components/ui/UiMenu.vue';
import { toast } from '../../feedback';
import SectionPage from '../../layout/SectionPage.vue';
import { applyMoneyDisplay } from '../../money';
import { refreshSummary, summary } from '../../summary';
import { useAction } from '../shared/action';
import { useLoad } from '../shared/load';
import LoadState from '../shared/LoadState.vue';
import BudgetCells from './BudgetCells.vue';
import ModelPrices from './ModelPrices.vue';
import MoreSettings from './MoreSettings.vue';
import ServerKeys from './ServerKeys.vue';
import SpendingHistory from './SpendingHistory.vue';
import TaskModels from './TaskModels.vue';

const { data, error, load } = useLoad(async () => {
  const [settings, models, usage] = await Promise.all([
    api.get<SettingsResponse>('/settings'),
    api.get<ModelSettingsResponse>('/models'),
    api.get<ProviderUsageMonth[]>('/models/usage'),
    refreshSummary(),
  ]);
  applyMoneyDisplay(settings);
  return { settings, models, usage };
});
const { run } = useAction();
const ready = computed(() => !!data.value && !!summary.value);

/* ---- Budget ------------------------------------------------------------------------------------------------------------- */
/** Follow-up delays live in the same settings, but are changed in “Automatic sending” */
const BUDGET_KEYS = [
  'monthlyBudgetUsd',
  'discoveryMaxUsdPerSearch',
  'usdToEur',
  'displayCurrency',
  'qualificationThreshold',
] as const satisfies readonly (keyof AppSettings)[];

async function saveBudget(fields: { [K in keyof AppSettings]?: AppSettings[K] | null }) {
  const settings = await api.put<SettingsResponse>('/settings', fields);
  data.value = { ...data.value!, settings };
  applyMoneyDisplay(settings);
  await refreshSummary();
}
async function setCurrency(displayCurrency: AppSettings['displayCurrency']): Promise<void> {
  await run('currency', () => saveBudget({ displayCurrency }));
}

/* ---- Models -------------------------------------------------------------------------------------------------------------- */
async function saveModels(choices: Partial<Record<AiTask, ModelChoice | null>>): Promise<void> {
  const models = await api.put<ModelSettingsResponse>('/models', choices);
  data.value = { ...data.value!, models };
}
async function saveModel(task: AiTask, choice: ModelChoice): Promise<void> {
  await saveModels({ [task]: choice });
  toast(tr('Noted'));
}

/* ---- Reset to default ------------------------------------------------------------------------------------------------------ */
const resets = computed(() => {
  const stored = data.value?.settings.stored ?? [];
  return [
    {
      key: 'budget',
      label: tr('Go back to the original budget'),
      hint: tr('The currency and the other limits too'),
      disabled: !BUDGET_KEYS.some((key) => stored.includes(key)),
    },
    {
      key: 'models',
      label: tr('Go back to the original models'),
      disabled: !data.value?.models.stored.length,
    },
  ];
});

const nothing = <K extends string>(keys: readonly K[]) =>
  Object.fromEntries(keys.map((key) => [key, null])) as Record<K, null>;

async function reset(what: string): Promise<void> {
  const { settings, models } = data.value!;
  const before = Object.fromEntries(BUDGET_KEYS.map((key) => [key, settings.values[key]]));
  const [apply, undo] =
    what === 'budget'
      ? [() => saveBudget(nothing(BUDGET_KEYS)), () => saveBudget(before)]
      : [() => saveModels(nothing(AI_TASKS)), () => saveModels(models.values)];
  const done = await run('reset', () => apply().then(() => true));
  if (done)
    toast(tr('Back to how it was at the start'), 'ok', undefined, {
      label: tr('Cancel'),
      run: () => void run('undo', undo),
    });
}
</script>

<template>
  <SectionPage
    :title="tr('Models and budget')"
    :text="tr('How much the AI can spend, and which model works for you.')"
  >
    <template v-if="ready" #actions>
      <UiMenu
        :items="resets"
        icon="more"
        button-class="btn ghost icon"
        align="end"
        :aria-label="tr('More actions')"
        @select="reset"
      />
    </template>

    <LoadState :ready="ready" :error="error" @retry="load">
      <template v-if="data && summary">
        <BudgetCells
          :settings="data.settings"
          :budget="summary.budget"
          :save="saveBudget"
          @currency="setCurrency"
        />
        <TaskModels
          :models="data.models"
          :save="saveModel"
          @pick="(task, choice) => run('model', () => saveModel(task, choice))"
        />
        <ServerKeys @changed="load" />
        <SpendingHistory v-if="data.usage.length" :usage="data.usage" />
        <ModelPrices :models="data.models" />
        <MoreSettings :values="data.settings.values" :save="saveBudget" />
      </template>
    </LoadState>
  </SectionPage>
</template>

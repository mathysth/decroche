<script setup lang="ts">
/** Form for the settings declared by a module: drawn from its manifest, it writes no interface */
import { ref, watch } from 'vue';

import type { ModuleInfo } from '../../../shared/modules';
import {
  textMax,
  type ModuleSetting,
  type ModuleSettingValue,
} from '../../../shared/module-settings';
import { currentLocale, tr, trServer } from '../../../shared/i18n';
import UiSelect from '../../components/ui/UiSelect.vue';
import UiSwitch from '../../components/ui/UiSwitch.vue';
import InputCell from '../shared/InputCell.vue';

const props = defineProps<{
  module: ModuleInfo;
  /** Throws an error if the server refuses */
  save: (values: Record<string, ModuleSettingValue>) => Promise<void>;
}>();
/** Switch and list: a refusal is shown, the control returns to its value */
const emit = defineEmits<{ pick: [values: Record<string, ModuleSettingValue>] }>();

const valueOf = (setting: ModuleSetting) => props.module.values[setting.key];
/** “0,25” in French, “0.25” in English; both can be typed */
const decimal = (value: number) =>
  value.toLocaleString(currentLocale(), { useGrouping: false, maximumFractionDigits: 10 });
const hint = (setting: ModuleSetting) => (setting.help ? trServer(setting.help) : undefined);

async function saveNumber(setting: ModuleSetting & { type: 'number' }, typed: string) {
  const value = Number(typed.replace(/\s/g, '').replace(',', '.') || NaN);
  const { min = -Infinity, max = Infinity } = setting;
  if (!Number.isFinite(value) || value < min || value > max)
    throw new Error(
      Number.isFinite(min) && Number.isFinite(max)
        ? tr('Enter a number between {min} and {max}.', { min: decimal(min), max: decimal(max) })
        : tr('Enter a number.'),
    );
  await props.save({ [setting.key]: value });
}

/* ---- Long texts: saved on leaving the field ------------- */
const drafts = ref<Record<string, string>>({});
watch(
  () => props.module.values,
  (values) =>
    (drafts.value = Object.fromEntries(
      props.module.settings
        .filter(({ type }) => type === 'longtext')
        .map(({ key }) => [key, String(values[key] ?? '')]),
    )),
  { immediate: true },
);
function saveDraft(setting: ModuleSetting): void {
  const draft = drafts.value[setting.key]!.trim();
  if (draft !== valueOf(setting)) emit('pick', { [setting.key]: draft });
}
</script>

<template>
  <div class="cells">
    <template v-for="setting in module.settings" :key="setting.key">
      <InputCell
        v-if="setting.type === 'number'"
        :label="trServer(setting.label)"
        :hint="hint(setting)"
        :value="decimal(Number(valueOf(setting)))"
        :unit="setting.unit && trServer(setting.unit)"
        inputmode="decimal"
        :save="(typed) => saveNumber(setting, typed)"
      />
      <InputCell
        v-else-if="setting.type === 'text'"
        :label="trServer(setting.label)"
        :hint="hint(setting)"
        :value="String(valueOf(setting) ?? '')"
        inputmode="text"
        :maxlength="textMax(setting)"
        wide
        :save="(typed) => save({ [setting.key]: typed })"
      />
      <div v-else-if="setting.type === 'longtext'" class="cell column">
        <div class="label">
          {{ trServer(setting.label) }}
          <small v-if="setting.help">{{ hint(setting) }}</small>
        </div>
        <textarea
          v-model="drafts[setting.key]"
          rows="3"
          :aria-label="trServer(setting.label)"
          :maxlength="textMax(setting)"
          :placeholder="setting.placeholder && trServer(setting.placeholder)"
          @blur="saveDraft(setting)"
        ></textarea>
      </div>
      <div v-else class="cell">
        <div class="label">
          {{ trServer(setting.label) }}
          <small v-if="setting.help">{{ hint(setting) }}</small>
        </div>
        <UiSwitch
          v-if="setting.type === 'boolean'"
          :model-value="valueOf(setting) === true"
          :aria-label="trServer(setting.label)"
          @update:model-value="emit('pick', { [setting.key]: $event })"
        />
        <UiSelect
          v-else-if="setting.type === 'choice'"
          :model-value="String(valueOf(setting))"
          :options="setting.choices.map(({ value, label }) => ({ value, label: trServer(label) }))"
          :aria-label="trServer(setting.label)"
          @change="emit('pick', { [setting.key]: $event })"
        />
      </div>
    </template>
  </div>
</template>

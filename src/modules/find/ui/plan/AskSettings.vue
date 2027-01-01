<script setup lang="ts">
/** “More settings” of a request: nothing is required, everything already has a good value */
import { computed, onMounted, ref } from 'vue';

import { JourneyField, UiField, UiSelect } from '../../../../sdk/components';
import {
  api,
  errorMessage,
  isAdmin,
  type ModelSettingsResponse,
  providerName,
  type SettingsResponse,
  tr,
} from '../../../../sdk/ui';

import type { SearchModelMode } from '../../shared/search-models';
import type { SourcesSettingsResponse } from '../../shared/types';
import { request } from './ask';
import CapField from './CapField.vue';
import { modelsText } from './models';
import SourceSwitches from './SourceSwitches.vue';

const settings = ref<SettingsResponse | null>(null);
const models = ref<ModelSettingsResponse | null>(null);
const sources = ref<SourcesSettingsResponse | null>(null);
const error = ref('');

async function load(): Promise<void> {
  error.value = '';
  try {
    [settings.value, models.value, sources.value] = await Promise.all([
      api.get<SettingsResponse>('/settings'),
      api.get<ModelSettingsResponse>('/models'),
      api.get<SourcesSettingsResponse>('/modules/find/sources/settings'),
    ]);
  } catch (e) {
    error.value = errorMessage(e);
  }
}
onMounted(load);

const openaiMissing = computed(() => !!models.value && !models.value.openaiConfigured);
const modelOptions = computed<
  { value: SearchModelMode; label: string; hint?: string; disabled?: boolean }[]
>(() => [
  { value: 'settings', label: tr('Comme dans les réglages') },
  { value: 'claude', label: providerName('claude') },
  {
    value: 'openai',
    label: providerName('openai'),
    hint: openaiMissing.value ? tr('Pas encore branché') : undefined,
    disabled: openaiMissing.value,
  },
]);
</script>

<template>
  <p v-if="error" class="notice danger" role="alert">
    <span class="grow">{{ error }}</span>
    <button type="button" class="link" @click="load">{{ tr('Réessayer') }}</button>
  </p>
  <div v-else class="stack settings">
    <div class="fields">
      <JourneyField
        v-model="request.journey"
        :label="tr('Pour commencer avec ceux que tu gardes')"
      />
      <CapField
        v-model="request.maxUsd"
        :usual-usd="settings?.values.discoveryMaxUsdPerSearch ?? null"
      />
      <UiField
        :label="tr('Qui cherche')"
        :hint="models ? modelsText(request.models, models) : undefined"
        group
      >
        <UiSelect
          v-model="request.models"
          :options="modelOptions"
          :searchable="false"
          :aria-label="tr('Qui cherche')"
        />
        <RouterLink v-if="openaiMissing && isAdmin" class="link small" to="/settings/models#keys">{{
          tr('Brancher {name}', { name: providerName('openai') })
        }}</RouterLink>
      </UiField>
    </div>
    <div v-if="sources">
      <h2>{{ tr('Où je cherche') }}</h2>
      <SourceSwitches
        :model-value="request.sources ?? sources.config.enabled"
        :sources="sources.sources"
        :availability="sources.status.availability"
        @update:model-value="request.sources = $event"
      />
    </div>
  </div>
</template>

<style scoped>
.settings {
  gap: var(--s5);
}

.fields {
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
}

h2 {
  margin-bottom: 8px;
  color: var(--text-2);
  font-size: var(--fs-14);
  font-weight: 500;
}
</style>

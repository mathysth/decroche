<script setup lang="ts">
/**
 * Où il cherche, pour cette recherche : les sources, et la zone comprise par les bases de lieux gratuites.
 * Chaque geste est enregistré tout de suite.
 */
import { computed, onMounted, ref, shallowRef } from 'vue';

import { UiField } from '../../../../sdk/components';
import { api, errorMessage, toast, tr, trServer, uid } from '../../../../sdk/ui';

import type {
  SearchSourcesResponse,
  SearchSourcesSelection,
  SearchSourceStats,
} from '../../shared/types';
import SourceSwitches from './SourceSwitches.vue';

const props = defineProps<{ searchId: number; geography: string; disabled: boolean }>();
const own = `/modules/find/sources/searches/${props.searchId}`;

const data = shallowRef<SearchSourcesResponse | null>(null);
const area = ref('');
const locating = ref(false);
const error = ref('');

async function load(): Promise<void> {
  error.value = '';
  try {
    data.value = await api.get<SearchSourcesResponse>(own);
    area.value = data.value.selection.areaQuery ?? '';
  } catch (e) {
    error.value = errorMessage(e);
  }
}
onMounted(load);

/* ---- Un envoi après l'autre : deux gestes rapides gardent leur ordre, et la réponse du dernier fait foi ---- */
let line = Promise.resolve(true);
function save(change: Partial<SearchSourcesSelection>): Promise<boolean> {
  if (!data.value) return line;
  const selection = { ...data.value.selection, ...change };
  data.value = { ...data.value, selection };
  return (line = line.then(async () => {
    try {
      const answer = await api.put<SearchSourcesResponse>(own, selection);
      if (data.value?.selection === selection) data.value = answer;
      return true;
    } catch (e) {
      toast(errorMessage(e), 'danger');
      await load();
      return false;
    }
  }));
}
function saveArea(): Promise<boolean> {
  const areaQuery = area.value.trim() || null;
  return areaQuery === data.value?.selection.areaQuery ? line : save({ areaQuery });
}

/** Zone comprise pour ce qui est écrit maintenant ; une ancienne réponse ne compte plus */
const found = computed(() => {
  const { selection, stats } = data.value ?? {};
  return stats?.area && stats.area.query === (selection?.areaQuery ?? props.geography)
    ? stats.area
    : null;
});

async function locate(): Promise<void> {
  if (locating.value || !data.value) return;
  locating.value = true;
  try {
    if (!(await saveArea())) return;
    const stats = await api.post<SearchSourceStats>(`${own}/area`);
    data.value = { ...data.value, stats };
  } catch (e) {
    toast(errorMessage(e), 'danger');
  } finally {
    locating.value = false;
  }
}

/* ---- Suggestions de villes et de régions pendant la saisie ---------------------------------------------------------- */
const listId = uid('area');
const suggestions = ref<{ label: string }[]>([]);
let timer = 0;
let asked = '';
function suggest(): void {
  window.clearTimeout(timer);
  asked = area.value.trim();
  // Choisie dans la liste : on vérifie la zone sans attendre
  if (suggestions.value.some(({ label }) => label === asked)) {
    void locate();
    return;
  }
  if (asked.length < 2) return;
  timer = window.setTimeout(async () => {
    const query = asked;
    try {
      const { items } = await api.get<{ items: { label: string }[] }>(
        `/modules/find/sources/places?q=${encodeURIComponent(query)}`,
      );
      if (query === asked) suggestions.value = items;
    } catch {
      // Les suggestions sont un plus : la zone s'écrit très bien sans elles
    }
  }, 300);
}
</script>

<template>
  <p v-if="error" class="notice danger" role="alert">
    <span class="grow">{{ error }}</span>
    <button type="button" class="link" @click="load">{{ tr('Réessayer') }}</button>
  </p>
  <div v-if="data" class="stack sources">
    <SourceSwitches
      :model-value="data.selection.sources"
      :sources="data.sources"
      :availability="data.availability"
      :disabled="disabled"
      @update:model-value="save({ sources: $event })"
    />
    <UiField :label="tr('Zone pour les bases de lieux')" group>
      <div class="row nowrap">
        <input
          v-model="area"
          type="text"
          maxlength="200"
          :list="listId"
          :placeholder="geography"
          :disabled="disabled"
          :aria-label="tr('Zone pour les bases de lieux')"
          @input="suggest"
          @change="saveArea"
          @keydown.enter.prevent="locate"
        />
        <datalist :id="listId">
          <option v-for="{ label } in suggestions" :key="label" :value="label"></option>
        </datalist>
        <button type="button" class="btn" :disabled="disabled || locating" @click="locate">
          {{ locating ? tr('Je regarde…') : tr('Vérifier') }}
        </button>
      </div>
      <span v-if="found" class="hint" role="status">{{
        found.departements.length
          ? tr('Je comprends {place}, départements {list}.', {
              place: found.label,
              list: found.departements.join(', '),
            })
          : tr('Je comprends {place}.', { place: found.label })
      }}</span>
      <span v-else-if="data.stats.areaError" class="small danger-text" role="alert">{{
        trServer(data.stats.areaError)
      }}</span>
      <span v-else class="hint">{{
        tr('Laisse vide pour reprendre celle du plan. Une ville, un département ou une région.')
      }}</span>
    </UiField>
  </div>
</template>

<style scoped>
.sources {
  gap: var(--s4);
}
</style>

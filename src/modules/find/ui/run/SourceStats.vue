<script setup lang="ts">
/**
 * Ce que les bases de lieux gratuites ont donné, et de quoi les interroger tout de suite : gratuit,
 * rien n'est vérifié, les nouveaux lieux attendent la prochaine recherche.
 */
import { computed, onMounted, ref, watch } from 'vue';

import { api, errorMessage, inWords, plural, toast, tr, trServer } from '../../../../sdk/ui';

import type { OpenDataSummary, SearchSourcesResponse, SourceRunStat } from '../../shared/types';
import { sourceName, SOURCE_NAMES } from '../source-names';

const props = defineProps<{ searchId: number; updatedAt: string; active: boolean }>();
/** De nouvelles sources sont notées sur des candidats déjà là */
const emit = defineEmits<{ filled: [] }>();

const own = `/modules/find/sources/searches/${props.searchId}`;
const data = ref<SearchSourcesResponse | null>(null);
async function load(): Promise<void> {
  try {
    data.value = await api.get<SearchSourcesResponse>(own);
  } catch {
    // Un détail en plus : la recherche se lit très bien sans
  }
}
onMounted(load);
watch(() => props.updatedAt, load);

function answerOf({ state, fetched, detail }: SourceRunStat): string {
  if (state === 'error') return trServer(detail) ?? tr('n’a pas répondu');
  if (state === 'skipped') return trServer(detail) ?? tr('pas interrogée');
  return plural(fetched, 'lieu', 'lieux');
}

const canAsk = computed(() =>
  data.value?.sources.some(
    ({ id, type, finds }) =>
      type !== 'web' &&
      finds &&
      data.value?.selection.sources[id] &&
      data.value.availability[id]?.available,
  ),
);
const asking = ref(false);
const summary = ref<OpenDataSummary | null>(null);
async function ask(): Promise<void> {
  asking.value = true;
  try {
    const answer = await api.post<{ summary: OpenDataSummary; sources: SearchSourcesResponse }>(
      `${own}/open-data`,
    );
    data.value = answer.sources;
    summary.value = answer.summary;
    emit('filled');
  } catch (e) {
    toast(errorMessage(e), 'danger');
  } finally {
    asking.value = false;
  }
}

/** « J'en vois 34 : 12 déjà ici et 22 à vérifier la prochaine fois. » */
const said = computed(() => {
  if (!summary.value) return '';
  const { found, matched, elsewhere, filtered, waiting, areaError } = summary.value;
  if (areaError) return trServer(areaError);
  if (!found) return tr('Rien de plus dans ces bases.');
  const parts = [
    matched && tr('{matched} déjà ici', { matched }),
    elsewhere && tr('{elsewhere} déjà clients ou dans une autre recherche', { elsewhere }),
    filtered && tr('{filtered} hors sujet', { filtered }),
    waiting && tr('{waiting} à vérifier la prochaine fois', { waiting }),
  ].flatMap((part) => part || []);
  return tr('J’en vois {found} : {parts}.', { found, parts: inWords(parts) });
});
</script>

<template>
  <template v-if="data">
    <dl>
      <div v-for="stat in data.stats.sources" :key="stat.source" class="stat">
        <dt>{{ sourceName(stat.source) }}</dt>
        <dd>{{ answerOf(stat) }}</dd>
      </div>
      <div v-if="data.stats.googleEnriched" class="stat">
        <dt>{{ SOURCE_NAMES.google }}</dt>
        <dd>
          {{ plural(data.stats.googleEnriched, 'lieu complété', 'lieux complétés') }}
        </dd>
      </div>
      <div v-if="data.stats.pool.waiting" class="stat">
        <dt>{{ tr('En réserve') }}</dt>
        <dd>
          {{ plural(data.stats.pool.waiting, 'lieu à vérifier', 'lieux à vérifier') }}
        </dd>
      </div>
    </dl>
    <div v-if="canAsk && !active" class="ask">
      <button type="button" class="link small" :disabled="asking" @click="ask">
        {{ tr('Regarder maintenant dans les bases gratuites') }}
      </button>
      <p v-if="asking" class="muted small" role="status">
        {{ tr('Je regarde, ça peut prendre une ou deux minutes.') }}
      </p>
      <p v-else-if="said" class="small" role="status">{{ said }}</p>
    </div>
  </template>
</template>

<style scoped>
.ask {
  padding-top: 8px;
}
</style>

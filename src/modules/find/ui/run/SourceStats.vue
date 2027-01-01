<script setup lang="ts">
/**
 * What the free place databases have yielded, and a way to query them right away: free, nothing is verified, the new
 * places wait for the next search.
 */
import { computed, onMounted, ref, watch } from 'vue';

import { api, errorMessage, inWords, plural, toast, tr, trServer } from '../../../../sdk/ui';

import type { OpenDataSummary, SearchSourcesResponse, SourceRunStat } from '../../shared/types';
import { sourceName, SOURCE_NAMES } from '../source-names';

const props = defineProps<{ searchId: number; updatedAt: string; active: boolean }>();
/** New sources are noted on candidates already there */
const emit = defineEmits<{ filled: [] }>();

const own = `/modules/find/sources/searches/${props.searchId}`;
const data = ref<SearchSourcesResponse | null>(null);
async function load(): Promise<void> {
  try {
    data.value = await api.get<SearchSourcesResponse>(own);
  } catch {
    // An extra detail: the search reads perfectly well without it
  }
}
onMounted(load);
watch(() => props.updatedAt, load);

function answerOf({ state, fetched, detail }: SourceRunStat): string {
  if (state === 'error') return trServer(detail) ?? tr('didn’t answer');
  if (state === 'skipped') return trServer(detail) ?? tr('not asked');
  return plural(fetched, 'place');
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

/** “I see 34: 12 already here and 22 to verify next time.” */
const said = computed(() => {
  if (!summary.value) return '';
  const { found, matched, elsewhere, filtered, waiting, areaError } = summary.value;
  if (areaError) return trServer(areaError);
  if (!found) return tr('Nothing more in those databases.');
  const parts = [
    matched && tr('{matched} already here', { matched }),
    elsewhere && tr('{elsewhere} already clients or in another search', { elsewhere }),
    filtered && tr('{filtered} not relevant', { filtered }),
    waiting && tr('{waiting} to check next time', { waiting }),
  ].flatMap((part) => part || []);
  return tr('I can see {found}: {parts}.', { found, parts: inWords(parts) });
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
          {{ plural(data.stats.googleEnriched, 'place filled in', 'places filled in') }}
        </dd>
      </div>
      <div v-if="data.stats.pool.waiting" class="stat">
        <dt>{{ tr('In reserve') }}</dt>
        <dd>
          {{ plural(data.stats.pool.waiting, 'place to check', 'places to check') }}
        </dd>
      </div>
    </dl>
    <div v-if="canAsk && !active" class="ask">
      <button type="button" class="link small" :disabled="asking" @click="ask">
        {{ tr('Look in the free databases now') }}
      </button>
      <p v-if="asking" class="muted small" role="status">
        {{ tr('Looking now, it can take a minute or two.') }}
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

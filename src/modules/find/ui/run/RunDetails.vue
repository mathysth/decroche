<script setup lang="ts">
/** Le déroulé d'une recherche, à ouvrir : ce qui a été regardé, vérifié, trouvé et dépensé */
import { computed } from 'vue';

import { LevelMeter } from '../../../../sdk/components';
import { formatMoney, plural, tr } from '../../../../sdk/ui';

import type { DiscoverySearchDetail } from '../../shared/types';
import SourceStats from './SourceStats.vue';

const props = defineProps<{ search: DiscoverySearchDetail; active: boolean }>();
const emit = defineEmits<{ reload: [] }>();

const known = computed(() => props.search.counts.duplicate + props.search.counts.blocked);
const checked = computed(
  () =>
    props.search.items.filter(
      ({ status, verifyState }) =>
        status !== 'duplicate' &&
        status !== 'blocked' &&
        (verifyState === 'done' || verifyState === 'error'),
    ).length,
);
</script>

<template>
  <div class="details">
    <dl>
      <div class="stat">
        <dt>{{ tr('Trouvés') }}</dt>
        <dd>
          {{
            known
              ? tr('{count}, dont {known} que tu connaissais déjà', {
                  count: search.counts.total,
                  known,
                })
              : search.counts.total
          }}
        </dd>
      </div>
      <div class="stat">
        <dt>{{ tr('Vérifiés') }}</dt>
        <dd>
          {{ tr('{done} sur {total}', { done: checked, total: search.counts.total - known }) }}
        </dd>
      </div>
      <div class="stat">
        <dt>{{ tr('Qui correspondent') }}</dt>
        <dd>
          {{
            tr('{done} sur {total}', { done: search.counts.qualified, total: search.targetCount })
          }}
          <LevelMeter
            :value="search.counts.qualified / search.targetCount"
            :label="tr('Qui correspondent')"
          />
        </dd>
      </div>
      <div class="stat">
        <dt>{{ tr('Dépensé') }}</dt>
        <dd>
          {{
            tr('{done} sur {total}', {
              done: formatMoney(search.costUsd),
              total: formatMoney(search.estimate.capUsd),
            })
          }}
          <LevelMeter
            mode="budget"
            :value="search.costUsd / search.estimate.capUsd"
            :label="tr('Dépensé')"
          />
        </dd>
      </div>
      <div class="stat">
        <dt>{{ tr('Sur internet') }}</dt>
        <dd>
          <details v-if="search.queriesRun.length">
            <summary>
              {{ plural(search.queriesRun.length, 'recherche') }},
              {{ plural(search.rounds, 'passage') }}
            </summary>
            <ul>
              <li v-for="query in search.queriesRun" :key="query">{{ query }}</li>
            </ul>
          </details>
          <template v-else>{{ plural(search.webSearches, 'recherche') }}</template>
        </dd>
      </div>
    </dl>
    <SourceStats
      :search-id="search.id"
      :updated-at="search.updatedAt"
      :active="active"
      @filled="emit('reload')"
    />
  </div>
</template>

<style scoped>
.details {
  max-width: 560px;
  padding-left: 4px;
}

.details :deep(.stat) {
  display: grid;
  grid-template-columns: 160px minmax(0, 1fr);
  gap: 2px var(--s4);
  padding: 7px 0;
  border-bottom: 1px solid var(--line-soft);
  font-size: var(--fs-14);
}

.details :deep(dt) {
  color: var(--muted);
}

.details :deep(dd) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px var(--s3);
  overflow-wrap: anywhere;
}

summary {
  cursor: pointer;
}

ul {
  display: grid;
  gap: 4px;
  margin: 8px 0 0;
  padding-left: 18px;
  color: var(--text-2);
}

@media (max-width: 480px) {
  .details :deep(.stat) {
    grid-template-columns: 120px minmax(0, 1fr);
  }
}
</style>

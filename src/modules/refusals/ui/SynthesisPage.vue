<script setup lang="ts">
/**
 * Synthèse des refus : l'IA les lit tous et dit ce qui revient. Faite sur demande, pour les filtres choisis,
 * puis gardée. Elle coûte : le prix est dit avant.
 */
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { EmptyState, SectionPage } from '../../../sdk/components';
import {
  ago,
  api,
  confirmAction,
  errorMessage,
  formatMoney,
  providerName,
  toast,
  tr,
} from '../../../sdk/ui';

import type { RefusalFilters as Filters, RefusalSynthesisContent } from '../shared/refusals';
import { useRefusals, writeSynthesis, writingSynthesis } from './overview';
import {
  emptyTitle,
  EVERYTHING,
  filtersOf,
  isEverything,
  queryOf,
  reasonsOf,
  REFUSALS,
} from './reasons';
import RefusalFilters from './RefusalFilters.vue';
import RefusalList from './RefusalList.vue';
import ReviewComments from './ReviewComments.vue';

const route = useRoute();
const router = useRouter();

const filters = computed(() => filtersOf(route.query));
const setFilters = (next: Filters) => void router.replace({ query: queryOf(next) });
const { overview, error, load, queued, busy, run } = useRefusals(() => filters.value);

const reasons = computed(() => (overview.value ? reasonsOf(overview.value) : []));
const synthesis = computed(() => overview.value?.synthesis ?? null);
const count = computed(() => overview.value?.synthesisReasonCount ?? 0);
const review = () => run(() => api.post('/modules/refusals/backfill'));

async function write(): Promise<void> {
  if (!overview.value) return;
  const { model, synthesisEstimateUsd } = overview.value;
  const ok = await confirmAction({
    title: synthesis.value ? tr('Refaire la synthèse ?') : tr('Faire la synthèse ?'),
    message: tr(
      'Refus à lire : {count}, avec {provider} ({model}). Coût estimé : {cost}, compté dans le budget du mois.',
      {
        count: count.value,
        provider: providerName(model.writing.provider),
        model: model.writing.model,
        cost: formatMoney(synthesisEstimateUsd),
      },
    ),
    confirmLabel: synthesis.value ? tr('La refaire') : tr('Faire la synthèse'),
  });
  if (!ok) return;
  try {
    await writeSynthesis(filters.value);
    toast(tr('Synthèse prête'));
  } catch (e) {
    toast(errorMessage(e), 'danger');
  }
}

const rows = computed(() => new Map((overview.value?.rows ?? []).map((row) => [row.id, row])));
const rowsOf = ({ reasonIds = [] }: RefusalSynthesisContent['objections'][number]) =>
  reasonIds.flatMap((id) => rows.value.get(id) ?? []);
</script>

<template>
  <SectionPage
    :title="tr('Synthèse des refus')"
    :back="{
      to: router.resolve({ path: REFUSALS, query: route.query }).fullPath,
      label: tr('Refus'),
    }"
  >
    <template v-if="synthesis" #text>{{
      tr('Faite {ago} sur {count} refus, pour {cost}.', {
        ago: ago(synthesis.createdAt),
        count: synthesis.reasonCount,
        cost: formatMoney(synthesis.costUsd),
      })
    }}</template>
    <template v-if="synthesis" #actions>
      <button type="button" class="btn" :disabled="writingSynthesis || !count" @click="write">
        {{ tr('La refaire') }}
      </button>
    </template>

    <p v-if="error" class="notice danger" role="alert">
      <span class="grow">{{ error }}</span>
      <button type="button" class="link" @click="load">{{ tr('Réessayer') }}</button>
    </p>
    <div v-if="!overview && !error" class="stack" aria-busy="true">
      <span v-for="n in 4" :key="n" class="skeleton"></span>
    </div>

    <template v-if="overview">
      <RefusalFilters
        :filters="filters"
        :cities="overview.cities"
        :reasons="reasons"
        @change="setFilters"
      />
      <ReviewComments
        :batch="overview.backfill"
        :model="overview.model.reformulation"
        :queued="queued"
        :busy="busy"
        @review="review"
      />
      <p v-if="writingSynthesis" class="notice info" role="status">
        {{ tr('Je lis tous ces refus. Ça prend une minute ou deux, et elle sera gardée ici.') }}
      </p>

      <template v-if="synthesis">
        <p class="overview">{{ synthesis.content.overview }}</p>
        <h2 class="section-title">{{ tr('Ce qui revient') }}</h2>
        <ul class="list-plain objections">
          <li v-for="objection in synthesis.content.objections" :key="objection.title">
            <h3>{{ objection.title }}</h3>
            <p>{{ objection.detail }}</p>
            <details v-if="rowsOf(objection).length">
              <summary class="link">
                {{ tr('{count} refus', { count: rowsOf(objection).length }) }}
              </summary>
              <RefusalList :rows="rowsOf(objection)" />
              <p v-if="rowsOf(objection).length < objection.count" class="muted small">
                {{
                  tr('Supprimés depuis, ou trop anciens pour cette période : {count}.', {
                    count: objection.count - rowsOf(objection).length,
                  })
                }}
              </p>
            </details>
            <p v-else class="muted small">{{ tr('{count} refus', { count: objection.count }) }}</p>
          </li>
        </ul>
        <h2 class="section-title">{{ tr('Ce que ça dit du métier') }}</h2>
        <ul>
          <li v-for="insight in synthesis.content.sectorInsights" :key="insight">{{ insight }}</li>
        </ul>
        <h2 class="section-title">{{ tr('Des idées pour ton offre') }}</h2>
        <ul>
          <li v-for="{ idea, why } in synthesis.content.productIdeas" :key="idea">
            <strong>{{ idea }}</strong>
            <span class="muted why">{{ why }}</span>
          </li>
        </ul>
      </template>
      <EmptyState v-else-if="!count" :title="emptyTitle(filters)">
        <button
          v-if="!isEverything(filters)"
          type="button"
          class="btn"
          @click="setFilters(EVERYTHING)"
        >
          {{ tr('Voir tous les refus') }}
        </button>
      </EmptyState>
      <EmptyState
        v-else-if="!writingSynthesis"
        :title="tr('Pas encore de synthèse')"
        :text="
          tr(
            'Je lis tous ces refus et je te dis ce qui revient, ce que ça dit du métier et ce que tu pourrais changer.',
          )
        "
      >
        <button type="button" class="btn primary" @click="write">
          {{ tr('Faire la synthèse') }}
        </button>
        <button
          v-if="overview.latestSynthesis"
          type="button"
          class="btn ghost"
          @click="setFilters(overview.latestSynthesis.filters)"
        >
          {{ tr('Revoir la dernière') }}
        </button>
      </EmptyState>
    </template>
  </SectionPage>
</template>

<style scoped>
.skeleton {
  height: 64px;
  border-radius: var(--r);
}

.notice {
  margin-bottom: var(--s4);
}

.overview {
  font-size: var(--fs-18);
  overflow-wrap: anywhere;
}

ul:not(.list-plain) {
  display: grid;
  gap: var(--s2);
  margin: 0;
  padding-left: var(--s5);
}

.objections > li {
  padding: var(--s3) 0;
}

.objections > li:first-child {
  padding-top: 0;
}

.objections > li + li {
  border-top: 1px solid var(--line-soft);
}

summary {
  width: fit-content;
  margin-top: var(--s1);
  list-style: none;
}

summary::-webkit-details-marker {
  display: none;
}

.why {
  display: block;
}

@media (max-width: 860px) {
  summary {
    padding-block: 11px;
  }
}
</style>

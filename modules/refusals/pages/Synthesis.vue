<script setup>
/** L'IA lit tous les refus et dit ce qui revient. Faite sur demande, pour les filtres choisis, puis gardée. */
import { computed } from 'vue';
import { ago, core, t } from 'decroche';

import { list } from '../data.js';
import CatchUp from '../parts/CatchUp.vue';
import Filters from '../parts/Filters.vue';
import RefusalList from '../parts/RefusalList.vue';
import { SYNTHESIS_MAX } from '../reading.js';
import { EVERYTHING, isEverything, isWorking, queryOf, sameFilters } from '../refusals.js';
import { attempt, emptyTitle, useRefusals } from '../store.js';

const { data, error, reload, filters, setFilters, shown } = useRefusals(async () => ({
  syntheses: await list('syntheses', { sort: 'madeAt', desc: true }),
}));
const synthesis = computed(() =>
  data.value?.syntheses.find((other) => sameFilters(other.filters, filters.value)),
);
const content = computed(() => synthesis.value?.content);
const latest = computed(() => data.value.syntheses.find((other) => other.content));
const working = computed(() => !!synthesis.value && isWorking(synthesis.value));

async function write() {
  const yes = await core.ui.confirm({
    title: content.value ? t('Refaire la synthèse ?') : t('Faire la synthèse ?'),
    text: t('Refus à lire : {count}. C’est pris sur le budget IA du mois.', {
      count: Math.min(shown.value.length, SYNTHESIS_MAX),
    }),
    yes: content.value ? t('La refaire') : t('Faire la synthèse'),
  });
  if (yes)
    await attempt(() =>
      core.server.start({ name: 'synthesize', input: { filters: filters.value } }),
    );
}

const rowsById = computed(() => new Map(data.value.rows.map((row) => [row.id, row])));
const objections = computed(() =>
  content.value.objections.map((objection) => ({
    ...objection,
    rows: objection.refusalIds.flatMap((id) => rowsById.value.get(id) ?? []),
  })),
);
</script>

<template>
  <Page :title="t('Synthèse des refus')" :back="`./${queryOf(filters)}`">
    <template v-if="content" #text>{{
      t('Faite {ago} sur {count} refus.', { ago: ago(synthesis.madeAt), count: synthesis.count })
    }}</template>
    <template v-if="content" #actions>
      <button type="button" class="btn" :disabled="working || !shown.length" @click="write">
        {{ t('La refaire') }}
      </button>
    </template>

    <p v-if="error" class="notice danger" role="alert">
      <span class="grow">{{ error }}</span>
      <button type="button" class="link" @click="reload">{{ t('Réessayer') }}</button>
    </p>
    <Spinner v-else-if="!data" />

    <template v-if="data">
      <Filters
        :filters="filters"
        :cities="data.cities"
        :kinds="data.kinds"
        :reasons="data.reasons"
        @change="setFilters"
      />
      <CatchUp :rows="data.rows" :count="data.toRead" />
      <p v-if="working" class="notice info" role="status">
        {{ t('Je lis tous ces refus. Ça prend une minute ou deux, et elle sera gardée ici.') }}
      </p>
      <p v-else-if="synthesis?.failure" class="notice danger" role="alert">
        {{ synthesis.failure }}
      </p>

      <div v-if="content">
        <p class="overview">{{ content.overview }}</p>
        <h2 class="section-title">{{ t('Ce qui revient') }}</h2>
        <ul class="list-plain objections">
          <li v-for="{ title, detail, count, rows } in objections" :key="title">
            <h3>{{ title }}</h3>
            <p>{{ detail }}</p>
            <details v-if="rows.length">
              <summary class="link">{{ t('{count} refus', { count: rows.length }) }}</summary>
              <RefusalList :rows="rows" />
              <p v-if="rows.length < count" class="muted small">
                {{ t('Supprimés depuis : {count}.', { count: count - rows.length }) }}
              </p>
            </details>
            <p v-else class="muted small">{{ t('{count} refus', { count }) }}</p>
          </li>
        </ul>
        <h2 class="section-title">{{ t('Ce que ça dit du métier') }}</h2>
        <ul>
          <li v-for="insight in content.sectorInsights" :key="insight">{{ insight }}</li>
        </ul>
        <h2 class="section-title">{{ t('Des idées pour ton offre') }}</h2>
        <ul>
          <li v-for="{ idea, why } in content.productIdeas" :key="idea">
            <strong>{{ idea }}</strong>
            <span class="muted why">{{ why }}</span>
          </li>
        </ul>
      </div>
      <Empty v-else-if="!shown.length" :title="emptyTitle(filters)">
        <button
          v-if="!isEverything(filters)"
          type="button"
          class="btn"
          @click="setFilters(EVERYTHING)"
        >
          {{ t('Voir tous les refus') }}
        </button>
      </Empty>
      <Empty
        v-else-if="!working"
        :title="t('Pas encore de synthèse')"
        :text="
          t(
            'Je lis tous ces refus et je te dis ce qui revient, ce que ça dit du métier et ce que tu pourrais changer.',
          )
        "
      >
        <button type="button" class="btn primary" @click="write">
          {{ t('Faire la synthèse') }}
        </button>
        <button v-if="latest" type="button" class="btn ghost" @click="setFilters(latest.filters)">
          {{ t('Revoir la dernière') }}
        </button>
      </Empty>
    </template>
  </Page>
</template>

<style scoped>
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

.why {
  display: block;
}

@media (max-width: 860px) {
  summary {
    padding-block: 11px;
  }
}
</style>

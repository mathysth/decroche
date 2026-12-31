<script setup lang="ts">
/** « Plus de réglages » d'un plan : ce qui a déjà une bonne valeur, et ce que la recherche utilise */
import { computed, onMounted, ref } from 'vue';

import { ChipsInput, JourneyField, UiField } from '../../../../sdk/components';
import {
  api,
  errorMessage,
  EVERY_KIND,
  formatMoney,
  type Journey,
  leadKinds,
  type ModelSettingsResponse,
  plural,
  providerName,
  toast,
  tr,
  trade,
} from '../../../../sdk/ui';

import type { DiscoveryPlan, DiscoverySearchDetail } from '../../shared/types';
import CapField from './CapField.vue';
import LearnedRules from './LearnedRules.vue';
import { modelName } from './models';
import { MAX_QUERIES } from './plan';
import PlanColumns from './PlanColumns.vue';
import SearchSources from './SearchSources.vue';

const props = defineProps<{
  search: DiscoverySearchDetail;
  disabled: boolean;
  update: (search: DiscoverySearchDetail) => void;
}>();
const plan = defineModel<DiscoveryPlan>('plan', { required: true });

/** Plafond et façon de commencer : enregistrés à part du plan, même pendant la recherche */
async function put(what: 'cap' | 'journey', body: object): Promise<void> {
  try {
    props.update(
      await api.put<DiscoverySearchDetail>(
        `/modules/find/searches/${props.search.id}/${what}`,
        body,
      ),
    );
    toast(tr('C’est noté'));
  } catch (e) {
    toast(errorMessage(e), 'danger');
  }
}

const queries = computed({
  get: () => plan.value.searchQueries.join('\n'),
  set: (text) =>
    (plan.value = { ...plan.value, searchQueries: text.split('\n').slice(0, MAX_QUERIES) }),
});

/** Un métier que rien ne décrit : les bases de lieux cherchent les mots du plan, qui se corrigent ici */
const words = computed(() => {
  const { terms, entityType } = plan.value;
  const asked = entityType === EVERY_KIND ? leadKinds().map(({ id }) => id) : [entityType];
  const open = asked.some((id) => !trade().kinds.some((kind) => kind.id === id));
  return terms && open ? terms.words : null;
});
const setWords = (next: string[]) =>
  (plan.value = { ...plan.value, terms: { ...plan.value.terms!, words: next } });

/* ---- Ce que la recherche utilise et ce qu'elle a coûté --------------------------------------------------------------- */
const catalog = ref<ModelSettingsResponse['catalog']>([]);
onMounted(async () => {
  try {
    ({ catalog: catalog.value } = await api.get<ModelSettingsResponse>('/models'));
  } catch {
    // Sans le catalogue, l'identifiant du modèle suffit
  }
});
const models = computed(() => {
  const { provider, model, verifyProvider, verifyModel } = props.search;
  const searching = modelName({ provider, model }, catalog.value);
  const checking = modelName({ provider: verifyProvider, model: verifyModel }, catalog.value);
  return searching === checking
    ? tr('{name} cherche et vérifie.', { name: searching })
    : tr('{searching} cherche, {checking} vérifie.', { searching, checking });
});
const costs = computed(() =>
  props.search.costByProvider
    .filter(({ costUsd }) => costUsd > 0)
    .map(({ provider, costUsd }) => `${providerName(provider)} ${formatMoney(costUsd)}`)
    .join(', '),
);
</script>

<template>
  <div class="settings">
    <section class="fields">
      <JourneyField
        :model-value="search.journey"
        :label="tr('Pour commencer avec ceux que tu gardes')"
        @update:model-value="put('journey', { journey: $event as Journey })"
      />
      <CapField
        :model-value="search.maxUsd"
        :usual-usd="search.estimate.capUsd"
        @update:model-value="put('cap', { maxUsd: $event })"
      />
    </section>

    <section>
      <h2>{{ tr('Ce que je note en plus de ses coordonnées') }}</h2>
      <PlanColumns
        :model-value="plan.enrichments"
        :disabled="disabled"
        @update:model-value="plan = { ...plan, enrichments: $event }"
      />
    </section>

    <section>
      <h2>{{ tr('Où je cherche') }}</h2>
      <SearchSources :search-id="search.id" :geography="plan.geography" :disabled="disabled" />
    </section>

    <UiField
      :label="tr('Ce que je tape sur internet')"
      :hint="tr('Une recherche par ligne, {max} au plus.', { max: MAX_QUERIES })"
    >
      <textarea
        v-model="queries"
        :rows="Math.max(3, plan.searchQueries.length)"
        :disabled="disabled"
      ></textarea>
    </UiField>

    <UiField
      v-if="words && !disabled"
      :label="tr('Ce que je cherche dans les bases de lieux')"
      :hint="tr('Des mots qu’on lit dans leur nom, 5 au plus.')"
      group
    >
      <ChipsInput
        :model-value="words"
        :label="tr('Ce que je cherche dans les bases de lieux')"
        :max="5"
        @update:model-value="setWords"
      />
    </UiField>

    <section>
      <h2>{{ tr('Ce que tu m’as appris') }}</h2>
      <LearnedRules :search="search" :disabled="disabled" :update="update" />
    </section>

    <p class="muted small">
      {{ models }}
      {{
        tr('J’estime {places} à vérifier et {queries}.', {
          places: plural(search.estimate.candidates, 'lieu', 'lieux'),
          queries: plural(search.estimate.webSearches, 'recherche web', 'recherches web'),
        })
      }}
      <template v-if="costs">{{ tr('Dépensé : {costs}.', { costs }) }}</template>
    </p>
  </div>
</template>

<style scoped>
.settings {
  display: grid;
  gap: var(--s6);
}

.fields {
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
}

h2 {
  margin-bottom: 8px;
  font-size: var(--fs-15);
  font-weight: 600;
}
</style>

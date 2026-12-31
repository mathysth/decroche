<script setup lang="ts">
/** Ce qu'on veut parfois savoir d'une source : ce qu'on lui demande, ce qu'elle a donné, d'où elle vient */
import { computed } from 'vue';

import { Fold } from '../../../../../sdk/components';
import { formatDate, formatMoney, plural, tr, trServer } from '../../../../../sdk/ui';

import type {
  SourceOverviewEntry,
  SourcesOverviewResponse,
  SourcesSettingsResponse,
} from '../../../shared/types';
import { CONNECTORS, isBuiltin } from '../../source-names';
import { askedTo } from './terms';

const props = defineProps<{
  entry: SourceOverviewEntry;
  settings: SourcesSettingsResponse;
  overview: SourcesOverviewResponse;
}>();

const source = computed(() => props.entry.source);
const asked = computed(() =>
  // Une API ajoutée ne demande que ce que son adresse contient
  props.entry.type === 'api'
    ? []
    : askedTo(source.value, props.settings.placeKinds, props.settings.config),
);

/** Une source ajoutée n'a pas de fiche : on ne sait d'elle que ce qu'elle a donné */
const about = computed(() => (isBuiltin(source.value) ? CONNECTORS[source.value] : null));
const priceOf = (cost: 'free' | 'quota' | 'paid') => {
  const { ai, google } = props.overview;
  switch (cost) {
    case 'free':
      return tr('Gratuit');
    case 'quota':
      return tr('Gratuit jusqu’à {free} demandes par mois', { free: google.freeTier });
    case 'paid':
      return tr('Le modèle, plus {price} pour 1 000 recherches sur le web', {
        price: formatMoney(ai.webSearchUsd[ai.search.provider] * 1000),
      });
  }
};

const facts = computed(() => {
  const { records, lastUsedAt } = props.entry;
  return [
    ...(about.value
      ? [
          { label: tr('Ce qu’on y trouve'), text: about.value.brings },
          { label: tr('Pays'), text: about.value.coverage },
          { label: tr('Ce que ça coûte'), text: priceOf(about.value.cost) },
        ]
      : []),
    {
      label: tr('Dernière réponse'),
      text: lastUsedAt ? formatDate(lastUsedAt) : tr('Jamais interrogée'),
    },
    ...(records === null ? [] : [{ label: tr('Gardé ici'), text: plural(records, 'fiche') }]),
    ...(about.value ? [{ label: tr('Licence'), text: about.value.license }] : []),
  ];
});
</script>

<template>
  <Fold v-if="asked.length" :title="tr('Ce qu’on lui demande')">
    <p class="muted">{{ tr('D’après les types choisis dans « Sources ».') }}</p>
    <ul class="cells">
      <li v-for="{ kind, terms } in asked" :key="kind.id" class="cell">
        <span class="label terms">
          {{ trServer(kind.label) }}
          <small>{{ terms }}</small>
        </span>
      </li>
    </ul>
  </Fold>

  <Fold v-if="overview.recentSearches.length" :title="tr('Dernières recherches')">
    <ul class="cells">
      <li v-for="search in overview.recentSearches" :key="search.id" class="cell">
        <RouterLink class="label" :to="`/find/${search.id}`">{{ search.prompt }}</RouterLink>
        <span class="muted num">{{
          tr('{done} sur {total}', { done: search.bySource[source] ?? 0, total: search.total })
        }}</span>
      </li>
    </ul>
  </Fold>

  <Fold :title="tr('En savoir plus')">
    <p v-if="about" class="who">{{ about.who }}</p>
    <dl>
      <div v-for="{ label, text } in facts" :key="label">
        <dt>{{ label }}</dt>
        <dd>{{ text }}</dd>
      </div>
    </dl>
  </Fold>
</template>

<style scoped>
.muted {
  margin-bottom: var(--s3);
}

.num {
  flex: none;
  margin: 0;
}

.label {
  overflow-wrap: anywhere;
}

a.label:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.who {
  margin-bottom: var(--s3);
}

dl > div {
  display: grid;
  grid-template-columns: 160px minmax(0, 1fr);
  gap: 2px var(--s4);
  padding: 9px 0;
}

dl > div + div {
  border-top: 1px solid var(--line-soft);
}

dt {
  color: var(--muted);
}

@media (max-width: 860px) {
  dl > div {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

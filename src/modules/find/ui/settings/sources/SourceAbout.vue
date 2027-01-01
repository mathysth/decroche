<script setup lang="ts">
/** What you sometimes want to know about a source: what we ask it, what it has yielded, where it comes from */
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
  // An added API only asks for what its address contains
  props.entry.type === 'api'
    ? []
    : askedTo(source.value, props.settings.placeKinds, props.settings.config),
);

/** An added source has no record: all we know about it is what it has yielded */
const about = computed(() => (isBuiltin(source.value) ? CONNECTORS[source.value] : null));
const priceOf = (cost: 'free' | 'quota' | 'paid') => {
  const { ai, google } = props.overview;
  switch (cost) {
    case 'free':
      return tr('Free');
    case 'quota':
      return tr('Free up to {free} requests per month', { free: google.freeTier });
    case 'paid':
      return tr('The model, plus {price} per 1,000 web searches', {
        price: formatMoney(ai.webSearchUsd[ai.search.provider] * 1000),
      });
  }
};

const facts = computed(() => {
  const { records, lastUsedAt } = props.entry;
  return [
    ...(about.value
      ? [
          { label: tr('What you find there'), text: about.value.brings },
          { label: tr('Country'), text: about.value.coverage },
          { label: tr('What it costs'), text: priceOf(about.value.cost) },
        ]
      : []),
    {
      label: tr('Last answer'),
      text: lastUsedAt ? formatDate(lastUsedAt) : tr('Never asked'),
    },
    ...(records === null ? [] : [{ label: tr('Kept here'), text: plural(records, 'record') }]),
    ...(about.value ? [{ label: tr('Licence'), text: about.value.license }] : []),
  ];
});
</script>

<template>
  <Fold v-if="asked.length" :title="tr('What we ask for')">
    <p class="muted">{{ tr('Based on the types chosen in “Sources”.') }}</p>
    <ul class="cells">
      <li v-for="{ kind, terms } in asked" :key="kind.id" class="cell">
        <span class="label terms">
          {{ trServer(kind.label) }}
          <small>{{ terms }}</small>
        </span>
      </li>
    </ul>
  </Fold>

  <Fold v-if="overview.recentSearches.length" :title="tr('Latest searches')">
    <ul class="cells">
      <li v-for="search in overview.recentSearches" :key="search.id" class="cell">
        <RouterLink class="label" :to="`/find/${search.id}`">{{ search.prompt }}</RouterLink>
        <span class="muted num">{{
          tr('{done} of {total}', { done: search.bySource[source] ?? 0, total: search.total })
        }}</span>
      </li>
    </ul>
  </Fold>

  <Fold :title="tr('Find out more')">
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

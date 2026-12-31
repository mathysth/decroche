<script setup lang="ts">
/** Les recherches déjà faites : la demande, et où elle en est. Ce qui attend un geste d'abord. */
import { computed } from 'vue';
import { useRoute } from 'vue-router';

import { Icon, Spinner } from '../../../sdk/components';
import { ago, formatMoney, PHONE_QUERY, plural, tr, useMediaQuery } from '../../../sdk/ui';

import { planning } from './plan/ask';
import { loadSearches, searches, searchesError, searchesLoaded } from './searches';
import { byAttention, isActive, stateOf } from './words';

defineProps<{ current: number | null }>();
const emit = defineEmits<{ rename: [] }>();

const route = useRoute();
const phone = useMediaQuery(PHONE_QUERY);
/** Sur ordinateur, ce qui est ouvert à côté donne le titre de la page */
const heading = computed(() => (phone.value ? 'h1' : 'h2'));

const rows = computed(() =>
  byAttention(searches.value).map((search) => {
    // Le serveur range la demande avant que son plan soit prêt : on revient l'attendre, il n'y a encore rien à relire
    const preparing = search.status === 'draft' && search.prompt === planning.value;
    return {
      ...search,
      to: preparing ? '/find?new=1' : `/find/${search.id}`,
      state: preparing ? { text: tr('Je prépare le plan'), waiting: false } : stateOf(search),
    };
  }),
);
/** Ce que tout ça a donné, une fois qu'une recherche a coûté quelque chose */
const total = computed(() => {
  const kept = searches.value.reduce((sum, { counts }) => sum + counts.accepted, 0);
  const cost = searches.value.reduce((sum, { costUsd }) => sum + costUsd, 0);
  if (!cost) return '';
  return kept
    ? tr('En tout, {kept} pour {cost}.', { kept: plural(kept, 'gardé'), cost: formatMoney(cost) })
    : tr('En tout, {cost} dépensés.', { cost: formatMoney(cost) });
});
</script>

<template>
  <header>
    <component :is="heading" class="title">{{ tr('Trouver') }}</component>
    <RouterLink class="btn sm" to="/find?new=1"
      ><Icon name="plus" :size="16" />{{ tr('Nouvelle recherche') }}</RouterLink
    >
  </header>

  <nav class="scroll" :aria-label="tr('Recherches')">
    <div v-if="searchesError && !searches.length" class="notice danger" role="alert">
      <span class="grow">{{ searchesError }}</span>
      <button type="button" class="link" @click="loadSearches">{{ tr('Réessayer') }}</button>
    </div>
    <ul v-else-if="!searchesLoaded" class="list-plain" aria-hidden="true">
      <li v-for="n in 5" :key="n" class="ghost">
        <span class="skeleton" style="width: 84%"></span>
        <span class="skeleton" style="width: 46%"></span>
      </li>
    </ul>
    <p v-else-if="!rows.length" class="none">
      {{ tr('Tes recherches se rangent ici. Demande-moi la première.') }}
    </p>
    <template v-else>
      <ul class="list-plain">
        <li v-for="search in rows" :key="search.id" class="search-row">
          <RouterLink
            :to="search.to"
            class="search"
            :aria-current="search.id === current ? 'page' : undefined"
          >
            <span class="prompt">{{ search.title || search.prompt }}</span>
            <span class="state">
              <span class="doing" :class="{ waiting: search.state.waiting }"
                ><Spinner v-if="isActive(search.status)" :size="13" />{{ search.state.text }}</span
              >
              <span v-if="!isActive(search.status)" class="when">{{ ago(search.createdAt) }}</span>
            </span>
          </RouterLink>
          <button
            v-if="search.id === current"
            type="button"
            class="btn ghost icon sm rename"
            :aria-label="tr('Renommer la recherche')"
            :title="tr('Renommer la recherche')"
            @click="emit('rename')"
          >
            <Icon name="edit" :size="16" />
          </button>
        </li>
      </ul>
      <p v-if="total" class="total">{{ total }}</p>
    </template>
  </nav>

  <RouterLink
    class="import"
    to="/find/import"
    :aria-current="route.path === '/find/import' ? 'page' : undefined"
    ><Icon name="upload" :size="17" />{{ tr('Importer un fichier') }}</RouterLink
  >
</template>

<style scoped>
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--s3);
  padding: 20px 16px 10px 20px;
}

.title {
  font-size: var(--fs-24);
  letter-spacing: -0.025em;
}

nav {
  padding: 0 8px 16px;
}

.search-row {
  position: relative;
}

.search-row:has(.rename) .search {
  padding-right: 46px;
}

.rename {
  position: absolute;
  top: 5px;
  right: 6px;
}

.search {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 11px 12px 12px;
  border-radius: var(--r);
  transition: background-color var(--t-fast) var(--ease);
}

.search:hover,
.import:hover {
  background: var(--hover);
}

.search[aria-current],
.import[aria-current] {
  background: var(--sunken);
}

.prompt {
  display: -webkit-box;
  overflow: hidden;
  font-weight: 500;
  line-height: 1.35;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.state {
  display: flex;
  justify-content: space-between;
  gap: var(--s3);
  color: var(--muted);
  font-size: var(--fs-14);
}

.doing {
  display: flex;
  align-items: center;
  gap: 7px;
}

.waiting {
  color: var(--text);
}

.when {
  flex: none;
}

.ghost {
  display: grid;
  gap: 9px;
  padding: 14px 12px;
}

.none,
.total {
  padding: 10px 12px;
  color: var(--muted);
  font-size: var(--fs-14);
}

.notice {
  margin: 0 8px;
}

.import {
  display: flex;
  flex: none;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  margin: 8px;
  padding: 0 12px;
  border-radius: var(--r);
  color: var(--text-2);
  font-size: var(--fs-14);
  font-weight: 500;
}
</style>

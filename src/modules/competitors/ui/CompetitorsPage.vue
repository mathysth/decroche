<script setup lang="ts">
/** Les outils que tes clients ont déjà : pour chacun, le prix à citer et combien de tes clients y sont */
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import { EmptyState, SectionPage } from '../../../sdk/components';
import { errorMessage, fold, hostOf, plural, tr } from '../../../sdk/ui';

import { competitors, loadCompetitors } from './competitors';
import CompetitorDialog from './CompetitorDialog.vue';
import { knownPrice } from './prices';

const router = useRouter();

const loaded = ref(false);
const error = ref('');
async function load(): Promise<void> {
  error.value = '';
  try {
    await loadCompetitors();
    loaded.value = true;
  } catch (e) {
    error.value = errorMessage(e);
  }
}
onMounted(load);

/** Une courte liste se lit d'un coup d'œil : la recherche n'apparaît qu'au-delà */
const SEARCH_FROM = 9;
const query = ref('');
const shown = computed(() =>
  competitors.value
    .filter(({ name }) => fold(name).includes(fold(query.value.trim())))
    .sort((a, b) => b.clientCount - a.clientCount)
    .map((competitor) => ({ ...competitor, known: knownPrice(competitor) })),
);

const adding = ref(false);
</script>

<template>
  <SectionPage
    :title="tr('Concurrents')"
    :text="tr('Ce qu’ils coûtent, et combien de tes clients y sont.')"
  >
    <template v-if="competitors.length" #actions>
      <button type="button" class="btn primary" @click="adding = true">
        {{ tr('Ajouter') }}
      </button>
    </template>

    <p v-if="error" class="notice danger" role="alert">
      <span class="grow">{{ error }}</span>
      <button type="button" class="link" @click="load">{{ tr('Réessayer') }}</button>
    </p>
    <div v-if="!competitors.length && !loaded && !error" class="stack" aria-busy="true">
      <span v-for="n in 4" :key="n" class="skeleton"></span>
    </div>
    <EmptyState
      v-else-if="!competitors.length && loaded"
      :title="tr('Pas encore de concurrent')"
      :text="
        tr(
          'Un client te dit qu’il est déjà ailleurs ? Ajoute cet outil. Avec son site, je remplis sa fiche : son offre, ses prix, ses faiblesses.',
        )
      "
    >
      <button type="button" class="btn primary" @click="adding = true">
        {{ tr('Ajouter un concurrent') }}
      </button>
    </EmptyState>
    <template v-else-if="competitors.length">
      <input
        v-if="competitors.length >= SEARCH_FROM"
        v-model="query"
        type="search"
        :placeholder="tr('Chercher un concurrent')"
        :aria-label="tr('Chercher un concurrent')"
        autocomplete="off"
        class="search"
      />
      <ul class="list-plain">
        <li v-for="competitor in shown" :key="competitor.id">
          <RouterLink :to="`/sales/competitors/${competitor.id}`">
            <span class="who">
              <span class="name">{{ competitor.name }}</span>
              <span v-if="competitor.website" class="muted small">{{
                hostOf(competitor.website)
              }}</span>
            </span>
            <span v-if="competitor.known" class="known">
              <span class="num">{{ competitor.known.price }}</span>
              <span class="muted small">{{ competitor.known.origin }}</span>
            </span>
            <span v-else class="known muted">{{ tr('Prix inconnu') }}</span>
            <span class="count num" :class="{ muted: !competitor.clientCount }">{{
              competitor.clientCount ? plural(competitor.clientCount, 'client') : tr('aucun client')
            }}</span>
          </RouterLink>
        </li>
      </ul>
      <p v-if="!shown.length" class="muted" role="status">
        {{ tr('Aucun concurrent de ce nom.') }}
      </p>
    </template>

    <CompetitorDialog
      v-if="adding"
      @created="router.push(`/sales/competitors/${$event}`)"
      @close="adding = false"
    />
  </SectionPage>
</template>

<style scoped>
.skeleton {
  height: 52px;
  border-radius: var(--r);
}

.search {
  margin-bottom: var(--s3);
}

li {
  container-type: inline-size;
}

li + li {
  border-top: 1px solid var(--line-soft);
}

a {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr) 92px;
  gap: 2px var(--s4);
  align-items: center;
  min-height: 66px;
  margin: 0 -12px;
  padding: 10px 12px;
  border-radius: var(--r);
  overflow-wrap: anywhere;
}

a:hover {
  background: var(--hover);
}

.who,
.known {
  display: grid;
}

.name {
  font-weight: 600;
}

.count {
  text-align: right;
}

@container (max-width: 480px) {
  a {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .known {
    grid-row: 2;
    grid-column: 1 / -1;
  }
}
</style>

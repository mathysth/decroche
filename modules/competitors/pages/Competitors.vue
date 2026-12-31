<script setup>
/** Les outils que tes clients ont déjà : pour chacun, le prix à citer et combien de tes clients y sont */
import { computed, ref } from 'vue';
import { core, on, t, useAsync } from 'decroche';

import { hostOf, plain } from '../competitors.js';
import CompetitorDialog from '../parts/CompetitorDialog.vue';
import { list, loadCompetitors, pricesOf } from '../store.js';
import { knownPrice } from '../texts.js';

const { data, error, reload } = useAsync(async () => {
  const [competitors, clients, prices] = await Promise.all([
    loadCompetitors(),
    list('clients'),
    list('prices'),
  ]);
  return competitors
    .map((competitor) => ({
      ...competitor,
      clients: clients.filter(({ competitorId }) => competitorId === competitor.id).length,
      known: knownPrice(pricesOf(prices, competitor.id)),
    }))
    .sort((a, b) => b.clients - a.clients || a.name.localeCompare(b.name));
});
on('competitors.read', reload);

/** Une courte liste se lit d'un coup d'œil : la recherche n'apparaît qu'au-delà */
const SEARCH_FROM = 9;
const query = ref('');
const shown = computed(() =>
  data.value.filter(({ name }) => plain(name).includes(plain(query.value))),
);

const adding = ref(false);
function added({ id, name, website }) {
  core.ui.toast({
    text: website
      ? t('{name} est ajouté, je lis son site', { name })
      : t('{name} est ajouté', { name }),
  });
  core.ui.go({ to: `sheet/${id}` });
}
</script>

<template>
  <Page :title="t('Concurrents')" :text="t('Ce qu’ils coûtent, et combien de tes clients y sont.')">
    <template v-if="data?.length" #actions>
      <button type="button" class="btn primary" @click="adding = true">{{ t('Ajouter') }}</button>
    </template>

    <p v-if="error" class="notice danger" role="alert">
      <span class="grow">{{ error }}</span>
      <button type="button" class="link" @click="reload">{{ t('Réessayer') }}</button>
    </p>
    <Spinner v-else-if="!data" />
    <Empty
      v-else-if="!data.length"
      :title="t('Pas encore de concurrent')"
      :text="
        t(
          'Un client te dit qu’il est déjà ailleurs ? Ajoute cet outil. Avec son site, je remplis sa fiche : son offre, ses prix, ses faiblesses.',
        )
      "
    >
      <button type="button" class="btn primary" @click="adding = true">
        {{ t('Ajouter un concurrent') }}
      </button>
    </Empty>
    <div v-else>
      <input
        v-if="data.length >= SEARCH_FROM"
        v-model="query"
        type="search"
        :placeholder="t('Chercher un concurrent')"
        :aria-label="t('Chercher un concurrent')"
        autocomplete="off"
        class="search"
      />
      <ul class="list-plain">
        <li v-for="competitor in shown" :key="competitor.id">
          <Link :to="`sheet/${competitor.id}`" class="line">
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
            <span v-else class="known muted">{{ t('Prix inconnu') }}</span>
            <span class="count num" :class="{ muted: !competitor.clients }">{{
              competitor.clients
                ? t('{count} {count:client|clients}', { count: competitor.clients })
                : t('aucun client')
            }}</span>
          </Link>
        </li>
      </ul>
      <p v-if="!shown.length" class="muted" role="status">{{ t('Aucun concurrent de ce nom.') }}</p>
    </div>

    <CompetitorDialog v-if="adding" @saved="added" @close="adding = false" />
  </Page>
</template>

<style scoped>
.search {
  margin-bottom: var(--s3);
}

li {
  container-type: inline-size;
}

li + li {
  border-top: 1px solid var(--line-soft);
}

.line {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr) 92px;
  gap: 2px var(--s4);
  align-items: center;
  min-height: 66px;
  margin: 0 -12px;
  padding: 10px 12px;
  border-radius: var(--r);
  color: inherit;
  text-decoration: none;
  overflow-wrap: anywhere;
}

.line:hover {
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
  .line {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .known {
    grid-row: 2;
    grid-column: 1 / -1;
  }
}
</style>

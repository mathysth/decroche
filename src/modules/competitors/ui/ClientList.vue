<script setup lang="ts">
/** Ceux de tes clients qui sont chez ce concurrent : à appeler un par un, ou à la suite depuis Clients */
import { computed, ref } from 'vue';

import { StatusPill } from '../../../sdk/components';
import { ago, hostOf, tr } from '../../../sdk/ui';

import type { CompetitorClient, CompetitorDetail } from '../shared/competitors';

const props = defineProps<{ competitor: CompetitorDetail }>();
const emit = defineEmits<{ add: [] }>();

const FIRST = 10;
const all = ref(false);
const shown = computed(() =>
  all.value ? props.competitor.clients : props.competitor.clients.slice(0, FIRST),
);

const nameOf = (client: CompetitorClient) =>
  client.name || hostOf(client.website) || tr('Client n° {id}', { id: client.id });
const calledText = ({ lastCallAt }: CompetitorClient) =>
  lastCallAt ? tr('appelé {ago}', { ago: ago(lastCallAt) }) : tr('jamais appelé');
</script>

<template>
  <section>
    <div class="head">
      <h2 class="section-title">
        {{ tr('Tes clients chez lui') }}
        <span class="muted">{{ competitor.clientCount || '' }}</span>
      </h2>
      <button type="button" class="btn sm" @click="emit('add')">{{ tr('En ajouter un') }}</button>
    </div>
    <p v-if="!shown.length" class="muted">
      {{ tr('Personne pour l’instant. Tu peux aussi le dire dans les infos d’un client.') }}
    </p>
    <ul v-else class="list-plain">
      <li v-for="client in shown" :key="client.id">
        <div class="grow">
          <RouterLink :to="`/clients/${client.id}`" class="name">{{ nameOf(client) }}</RouterLink>
          <p class="muted small">
            {{ [client.city, calledText(client)].filter(Boolean).join(', ') }}
          </p>
        </div>
        <StatusPill :status="client.status" short />
      </li>
    </ul>
    <p v-if="shown.length" class="row links">
      <button
        v-if="shown.length < competitor.clients.length"
        type="button"
        class="link"
        @click="all = true"
      >
        {{ tr('Voir les {count} clients', { count: competitor.clients.length }) }}
      </button>
      <RouterLink
        :to="{ path: '/clients', query: { filter: 'all', competitor: competitor.id } }"
        class="link"
        >{{ tr('Les ouvrir dans Clients') }}</RouterLink
      >
    </p>
  </section>
</template>

<style scoped>
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--s3);
  margin: var(--s8) 0 var(--s1);
}

.head h2 {
  margin: 0;
}

.head .muted {
  font-weight: 400;
}

li {
  display: flex;
  align-items: center;
  gap: var(--s3);
  min-height: 60px;
  padding: var(--s2) 0;
}

li + li {
  border-top: 1px solid var(--line-soft);
}

.grow {
  overflow-wrap: anywhere;
}

.name {
  font-weight: 550;
}

.name:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.links {
  gap: var(--s2) var(--s5);
  margin-top: var(--s3);
}

@media (max-width: 860px) {
  /* Le nom se touche au pouce, sans rien écarter */
  .name {
    margin-block: -11px;
    padding-block: 11px;
  }

  .links .link {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
  }
}
</style>

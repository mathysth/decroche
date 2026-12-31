<script setup lang="ts">
/** À droite quand aucun client n'est ouvert : plus personne n'attend, on peut souffler ou prendre de l'avance. */
import { computed } from 'vue';

import { tr } from '../../shared/i18n';
import { agendaOf, itemsOf } from '../agenda/days';
import EmptyState from '../components/EmptyState.vue';
import { leadName, leads, leadsLoaded } from '../leads';
import { fresh, now } from './inbox';
import MoreClientsLink from './MoreClientsLink.vue';
import { flat, searching, show, tab } from './list';
import { momentInText } from './words';

const resting = computed(
  () => leadsLoaded.value && tab.value === 'todo' && !searching.value && !flat.value.length,
);
const text = computed(() => {
  const next = agendaOf(itemsOf(leads.value, now.value), now.value).days[0]?.items[0];
  return next?.todo.at
    ? tr('Plus personne n’attend. La suite : {name}, {when}.', {
        name: leadName(next.lead),
        when: momentInText(next.todo.at),
      })
    : tr('Plus personne n’attend.');
});
</script>

<template>
  <EmptyState v-if="resting" class="rest" :title="tr('Tu peux raccrocher.')" :text="text">
    <button v-if="fresh.length" type="button" class="btn primary" @click="show('new')">
      {{ tr('Voir les nouveaux ({count})', { count: fresh.length }) }}
    </button>
    <MoreClientsLink v-else />
  </EmptyState>
</template>

<style scoped>
.rest {
  margin: auto;
}
</style>

<script setup lang="ts">
/** Étapes ou tableau sans personne : pourquoi, et de quoi en sortir. */
import { computed } from 'vue';

import { tr } from '../../../shared/i18n';
import EmptyState from '../../components/EmptyState.vue';
import Icon from '../../components/Icon.vue';
import { leads, leadsError, loadLeads } from '../../leads';
import { fresh } from '../inbox';
import MoreClientsLink from '../MoreClientsLink.vue';
import { parts, query, searching, show, tab } from '../list';

const failed = computed(() => !!leadsError.value && !leads.value.length);
const title = computed(() => {
  if (failed.value) return tr('La liste ne s’affiche pas.');
  if (query.value.trim()) return tr('Personne avec ces mots.');
  if (searching.value) return tr('Personne avec ces filtres.');
  if (tab.value === 'todo') return tr('Plus personne n’attend.');
  if (tab.value === 'new') return tr('Tu as appelé tout le monde.');
  if (tab.value === 'calls') return tr('Aucun appel prévu.');
  if (tab.value === 'emails') return tr('Aucun e-mail prévu ni envoyé d’ici.');
  return tr('Aucun client pour l’instant.');
});
</script>

<template>
  <EmptyState class="nobody" :title="title" :text="failed ? leadsError! : undefined">
    <button v-if="failed" type="button" class="btn" @click="loadLeads">
      {{ tr('Réessayer') }}
    </button>
    <template v-else-if="searching">
      <button
        v-for="part in parts"
        :key="part.key"
        type="button"
        class="chip"
        :title="tr('Enlever')"
        @click="part.remove()"
      >
        {{ part.label }}<Icon name="x" :size="15" />
      </button>
      <button v-if="!parts.length" type="button" class="btn" @click="query = ''">
        {{ tr('Effacer la recherche') }}
      </button>
    </template>
    <MoreClientsLink v-else-if="!leads.length" />
    <button
      v-else-if="tab !== 'new' && fresh.length"
      type="button"
      class="btn"
      @click="show('new')"
    >
      {{ tr('Voir les nouveaux ({count})', { count: fresh.length }) }}
    </button>
  </EmptyState>
</template>

<style scoped>
.nobody {
  flex: 1;
  justify-content: safe center;
  overflow-y: auto;
}
</style>

<script setup lang="ts">
/** Stages or table with no one: why, and how to get out of it. */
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
  if (failed.value) return tr('The list isn’t loading.');
  if (query.value.trim()) return tr('No one matches these words.');
  if (searching.value) return tr('No one matches these filters.');
  if (tab.value === 'todo') return tr('Nobody is waiting any more.');
  if (tab.value === 'new') return tr('You’ve called everyone.');
  if (tab.value === 'calls') return tr('No calls planned.');
  if (tab.value === 'emails') return tr('No emails planned or sent from here.');
  return tr('No clients yet.');
});
</script>

<template>
  <EmptyState class="nobody" :title="title" :text="failed ? leadsError! : undefined">
    <button v-if="failed" type="button" class="btn" @click="loadLeads">
      {{ tr('Try again') }}
    </button>
    <template v-else-if="searching">
      <button
        v-for="part in parts"
        :key="part.key"
        type="button"
        class="chip"
        :title="tr('Remove')"
        @click="part.remove()"
      >
        {{ part.label }}<Icon name="x" :size="15" />
      </button>
      <button v-if="!parts.length" type="button" class="btn" @click="query = ''">
        {{ tr('Clear the search') }}
      </button>
    </template>
    <MoreClientsLink v-else-if="!leads.length" />
    <button
      v-else-if="tab !== 'new' && fresh.length"
      type="button"
      class="btn"
      @click="show('new')"
    >
      {{ tr('See the new ones ({count})', { count: fresh.length }) }}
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

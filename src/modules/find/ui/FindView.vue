<script setup lang="ts">
/**
 * Find: searches on the left, the conversation on the right. A single page for /find, /find/12 and /find/import. On a
 * large screen, /find is an empty request ready to be written; on a phone, the list comes first.
 */
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useRoute } from 'vue-router';

import { Icon, ImportPane, SplitView } from '../../../sdk/components';
import { tr } from '../../../sdk/ui';

import AskPane from './plan/AskPane.vue';
import SearchList from './SearchList.vue';
import SearchPane from './SearchPane.vue';
import { loadSearches, searches, searching } from './searches';

const route = useRoute();
const searchPane = ref<InstanceType<typeof SearchPane> | null>(null);
const id = computed(() => Number(route.params.id) || null);
const importing = computed(() => route.path === '/find/import');
const open = computed(() => importing.value || !!id.value || 'new' in route.query);

/** A search is running: its numbers move forward in the list */
let timer = 0;
onMounted(() => {
  void loadSearches();
  timer = window.setInterval(() => {
    if (!document.hidden && searching.value) void loadSearches();
  }, 4000);
});
onUnmounted(() => window.clearInterval(timer));
</script>

<template>
  <SplitView :open="open" :label="tr('Recherches')">
    <template #side>
      <SearchList :current="id" @rename="searchPane?.rename()" />
    </template>
    <template #default="{ sidebarCollapsed, showSidebar }">
      <ImportPane v-if="importing" back="/find" :back-label="tr('Retour aux recherches')" />
      <SearchPane v-else-if="id" ref="searchPane" :id="id" :key="id" />
      <AskPane v-else>
        <template v-if="sidebarCollapsed" #actions>
          <button type="button" class="btn sm" @click="showSidebar">
            <Icon name="panelLeft" :size="17" />
            {{ tr('Mes recherches') }}
            <span v-if="searches.length">({{ searches.length }})</span>
          </button>
        </template>
      </AskPane>
    </template>
  </SplitView>
</template>

<script setup lang="ts">
/** “Where it comes from”: who found it, with which words, and the pages read */
import { computed } from 'vue';

import { Fold } from '../../../../sdk/components';
import { tr } from '../../../../sdk/ui';

import type { DiscoveryEnrichment, DiscoveryItem } from '../../shared/types';
import Facts from './Facts.vue';
import { originOf } from './origin';

const props = defineProps<{ item: DiscoveryItem; columns: DiscoveryEnrichment[] }>();
const rows = computed(() => originOf(props.item, props.columns));
</script>

<template>
  <Fold small name="origin" :title="tr('Where they come from')"><Facts :rows="rows" /></Fold>
</template>

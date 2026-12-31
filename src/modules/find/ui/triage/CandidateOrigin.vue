<script setup lang="ts">
/** « D'où il vient » : qui l'a trouvé, avec quels mots, et les pages lues */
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
  <Fold small name="origin" :title="tr('D’où il vient')"><Facts :rows="rows" /></Fold>
</template>

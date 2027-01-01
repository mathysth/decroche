<script setup lang="ts">
/** Components placed here by the enabled modules. Attributes and listeners go to each. */
import { computed } from 'vue';

import { slotComponents } from './registry';
import type { UiSlot } from './types';

defineOptions({ inheritAttrs: false });
const props = defineProps<{ name: UiSlot }>();
const components = computed(() => slotComponents(props.name));
</script>

<template>
  <component :is="view" v-for="{ id, view } in components" :key="id" v-bind="$attrs" />
</template>

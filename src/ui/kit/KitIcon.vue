<script setup lang="ts">
/** An application icon; an unknown name doesn't break the page */
import { computed } from 'vue';

import Icon, { isIcon } from '../components/Icon.vue';

const props = withDefaults(defineProps<{ name: string; size?: number }>(), { size: 17 });
const known = computed(() => (isIcon(props.name) ? props.name : 'grid'));
</script>

<template><Icon :name="known" :size="size" /></template>

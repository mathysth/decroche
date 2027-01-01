<script setup>
/** Above the files: what goes on the left, and thumbnails or rows on the right */
import { t } from 'decroche';

import { setView, view } from '../store.js';

const VIEWS = [
  { value: 'list', label: t('As a list'), icon: 'list' },
  { value: 'grid', label: t('As thumbnails'), icon: 'grid' },
];
</script>

<template>
  <div class="bar">
    <slot />
    <Segmented
      :model-value="view"
      icon-only
      :options="VIEWS"
      :label="t('View')"
      @update:model-value="setView"
    />
  </div>
</template>

<style scoped>
.bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--s4);
}
</style>

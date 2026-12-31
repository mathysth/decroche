<script setup>
/** Au-dessus des fichiers : ce qu'on y met à gauche, et vignettes ou lignes à droite */
import { t } from 'decroche';

import { setView, view } from '../store.js';

const VIEWS = [
  { value: 'list', label: t('En liste'), icon: 'list' },
  { value: 'grid', label: t('En vignettes'), icon: 'grid' },
];
</script>

<template>
  <div class="bar">
    <slot />
    <Segmented
      :model-value="view"
      icon-only
      :options="VIEWS"
      :label="t('Affichage')"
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

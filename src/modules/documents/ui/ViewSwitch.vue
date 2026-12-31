<script setup lang="ts">
/** Vignettes ou lignes, le même choix partout sur cet appareil */
import { UiSegmented } from '../../../sdk/components';
import { tr } from '../../../sdk/ui';
import { view, type View } from './documents';

const OPTIONS: { value: View; label: string; icon: 'grid' | 'list' }[] = [
  { value: 'list', label: tr('En liste'), icon: 'list' },
  { value: 'grid', label: tr('En vignettes'), icon: 'grid' },
];
</script>

<template>
  <UiSegmented v-model="view" icon-only :options="OPTIONS" :label="tr('Affichage')" />
</template>

<script setup lang="ts">
/** New clients: what a module offers, otherwise import a file */
import { computed } from 'vue';

import { tr } from '../../shared/i18n';
import { leads } from '../leads';
import { moreClients } from '../modules/registry';

const text = computed(() => {
  const more = moreClients.value;
  if (!more) return tr('Importer un fichier');
  return leads.value.length ? more.label : more.firstLabel;
});
</script>

<template>
  <RouterLink :to="moreClients?.to ?? '/clients/import'" class="btn primary">{{ text }}</RouterLink>
</template>

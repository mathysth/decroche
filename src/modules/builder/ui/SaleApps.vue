<script setup lang="ts">
/** Les blocs des modules sur une vente, dans la fiche du client */
import { computed } from 'vue';

import { trServer, type SaleSlotEmits, type SaleSlotProps } from '../../../sdk/ui';

import AppBlock from './AppBlock.vue';
import { liveApps } from './apps';
import { useLiveEvents } from './live';

const props = defineProps<SaleSlotProps>();
const emit = defineEmits<SaleSlotEmits>();
const apps = computed(() =>
  liveApps.value.flatMap((app) => (app.sale ? [{ app, label: trServer(app.sale.label) }] : [])),
);
// Un bloc change la vente par le core : sa carte se relit
useLiveEvents(({ name, data }) => {
  if (name === 'sale.changed' && (data as { saleId: number }).saleId === props.sale.id)
    emit('changed');
});
</script>

<template>
  <section v-for="{ app, label } in apps" :key="app.id">
    <h3>{{ label }}</h3>
    <AppBlock
      :app="app"
      :label="label"
      :place="{
        view: 'sale',
        sale: { id: sale.id, clientId: sale.leadId, clientName: sale.clientName },
      }"
    />
  </section>
</template>

<style scoped>
h3 {
  margin: var(--s5) 0 2px;
}

section:has(.nothing) {
  display: none;
}
</style>

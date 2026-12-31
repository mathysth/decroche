<script setup lang="ts">
/** Les blocs des modules sur une entreprise trouvée, dans « Préparer l'appel » */
import { computed } from 'vue';

import { trServer } from '../../../sdk/ui';

import AppBlock from './AppBlock.vue';
import { liveApps } from './apps';

defineProps<{ id: number; leadId: number | null; disabled?: boolean }>();
const emit = defineEmits<{ filled: [] }>();
const apps = computed(() =>
  liveApps.value.flatMap((app) => (app.found ? [{ app, label: trServer(app.found.label) }] : [])),
);
</script>

<template>
  <section v-for="{ app, label } in apps" :key="app.id">
    <h4>{{ label }}</h4>
    <AppBlock
      :app="app"
      :label="label"
      :place="{ view: 'found', found: { id, clientId: leadId } }"
      @reveal="emit('filled')"
    />
  </section>
</template>

<style scoped>
h4 {
  margin: 0 0 4px;
  color: var(--muted);
  font-size: var(--fs-13);
  font-weight: 400;
}
</style>

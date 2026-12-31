<script setup lang="ts">
/** Les blocs des modules sur une entreprise trouvée, dans « Préparer l'appel » */
import { computed } from 'vue';

import { liveApps } from './apps';
import FoundApp from './FoundApp.vue';

defineProps<{ id: number; leadId: number | null; disabled?: boolean }>();
const emit = defineEmits<{ filled: [] }>();
const apps = computed(() => liveApps.value.filter(({ found }) => found));
</script>

<template>
  <FoundApp
    v-for="app in apps"
    :key="app.id"
    :app="app"
    :found="{ id, clientId: leadId }"
    @reveal="emit('filled')"
  />
</template>

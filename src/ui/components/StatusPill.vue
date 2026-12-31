<script setup lang="ts">
/** Statut d'un client : un point de la couleur choisie par l'admin, et son nom */
import { computed } from 'vue';

import { tr } from '../../shared/i18n';
import { statusDot, statusLabel } from '../statuses';

const props = defineProps<{ status: string; short?: boolean }>();

/** Version courte des statuts d'origine aux noms longs, tant que l'admin ne les a pas renommés */
const SHORT: Record<string, [string, string]> = {
  pas_de_reponse: [tr('Appelé (pas de réponse)'), tr('Pas de réponse')],
  rappeler: [tr('Rappeler le…'), tr('À rappeler')],
};
const label = computed(() => {
  const full = statusLabel(props.status);
  const short = SHORT[props.status];
  return props.short && short?.[0] === full ? short[1] : full;
});
</script>

<template>
  <span class="status">
    <span class="status-dot" :style="{ background: statusDot(status) }" aria-hidden="true"></span
    >{{ label }}
  </span>
</template>

<style scoped>
.status {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  white-space: nowrap;
}
</style>

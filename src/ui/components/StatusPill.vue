<script setup lang="ts">
/** Status of a client: a dot in the color chosen by the admin, and its name */
import { computed } from 'vue';

import { tr } from '../../shared/i18n';
import { statusDot, statusLabel } from '../statuses';

const props = defineProps<{ status: string; short?: boolean }>();

/** Short version of the original statuses with long names, as long as the admin hasn't renamed them */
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

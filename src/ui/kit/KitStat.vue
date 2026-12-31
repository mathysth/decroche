<script setup lang="ts">
import { computed } from 'vue';

import { tr } from '../../shared/i18n';
import Icon from '../components/Icon.vue';
import { percent } from './functions';

const props = defineProps<{
  label: string;
  value: string | number;
  hint?: string;
  /** Évolution, en % */
  delta?: number | null;
  downIsGood?: boolean;
}>();
const good = computed(() => (props.delta ?? 0) >= 0 !== !!props.downIsGood);
</script>

<template>
  <div class="kit-stat">
    <p class="muted small">{{ label }}</p>
    <p class="value">{{ value }}</p>
    <p v-if="delta !== null && delta !== undefined && delta !== 0" class="small">
      <span class="delta" :class="{ good }"
        ><Icon :name="delta > 0 ? 'arrowUp' : 'arrowDown'" :size="15" /><span class="sr-only">{{
          delta > 0 ? tr('En hausse de') : tr('En baisse de')
        }}</span
        >{{ percent(Math.abs(delta)) }}</span
      >
      <span v-if="hint" class="muted">{{ hint }}</span>
    </p>
    <p v-else-if="hint" class="muted small">{{ hint }}</p>
  </div>
</template>

<style scoped>
.kit-stat {
  display: grid;
  align-content: start;
  gap: 2px;
  min-width: 0;
  padding: var(--s4) var(--s5);
  border-radius: var(--r-lg);
  background: var(--sunken);
}

.value {
  overflow: hidden;
  font-size: var(--fs-24);
  font-weight: 650;
  letter-spacing: -0.02em;
  line-height: var(--lh-tight);
  text-overflow: ellipsis;
}

.delta {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-right: 6px;
  color: var(--danger-strong);
  font-weight: 550;
}

.delta.good {
  color: var(--ok);
}
</style>

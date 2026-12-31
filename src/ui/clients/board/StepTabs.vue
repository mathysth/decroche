<script setup lang="ts">
/** Les étapes en une ligne, sur téléphone : laquelle on regarde, combien ils sont, et comment aller à une autre. */
import { ref, watch } from 'vue';

import { tr } from '../../../shared/i18n';
import { leadsLoaded } from '../../leads';
import { scrollMotion } from '../../scroll';
import type { Lane } from './lanes';

const props = defineProps<{
  lanes: Lane[];
  /** Rang de l'étape à l'écran */
  at: number;
}>();
const emit = defineEmits<{ go: [at: number] }>();

const row = ref<HTMLElement | null>(null);
/** On change d'étape du doigt : son nom reste à l'écran */
watch(
  () => props.at,
  (at) => {
    const name = row.value?.children[at] as HTMLElement | undefined;
    if (name) row.value!.scrollTo({ left: name.offsetLeft - 48, behavior: scrollMotion() });
  },
);
</script>

<template>
  <div ref="row" class="names" role="group" :aria-label="tr('Étapes')">
    <button
      v-for="(lane, index) in lanes"
      :key="lane.step.key"
      type="button"
      :aria-current="index === at || undefined"
      @click="emit('go', index)"
    >
      <span class="status-dot" :style="{ background: lane.step.color }"></span>{{ lane.step.label
      }}<span v-if="leadsLoaded" class="count">{{ lane.leads.length }}</span>
    </button>
  </div>
</template>

<style scoped>
.names {
  position: relative;
  display: flex;
  flex: none;
  gap: 18px;
  margin-bottom: 8px;
  padding: 0 16px;
  overflow-x: auto;
  border-bottom: 1px solid var(--line);
  scrollbar-width: none;
}

button {
  display: flex;
  flex: none;
  align-items: center;
  gap: 7px;
  height: 44px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--muted);
  font: inherit;
  font-size: var(--fs-14);
  font-weight: 550;
  white-space: nowrap;
  cursor: pointer;
}

button[aria-current] {
  box-shadow: inset 0 -2px 0 var(--text);
  color: var(--text);
}

button:focus-visible {
  outline-offset: -2px;
}

.count {
  color: var(--muted);
  font-weight: 400;
}
</style>

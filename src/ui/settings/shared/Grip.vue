<script setup lang="ts">
/** Poignée d'une ligne qu'on range (reorder.ts) : on la glisse, ou on la déplace avec les flèches du clavier */
import { tr } from '../../../shared/i18n';
import Icon from '../../components/Icon.vue';

defineProps<{ name: string; dragging?: boolean }>();
const emit = defineEmits<{ grab: [event: PointerEvent]; nudge: [event: KeyboardEvent] }>();
</script>

<template>
  <button
    type="button"
    class="grip"
    :class="{ dragging }"
    data-grip
    :aria-label="tr('Déplacer {name}', { name })"
    :title="tr('Glisse, ou utilise les flèches du clavier')"
    @pointerdown="emit('grab', $event)"
    @keydown="emit('nudge', $event)"
  >
    <Icon name="grip" :size="18" />
  </button>
</template>

<style scoped>
.grip {
  display: grid;
  flex: none;
  place-items: center;
  width: 32px;
  height: var(--control-h);
  padding: 0;
  border: 0;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--muted);
  cursor: grab;
  touch-action: none;
}

.dragging {
  cursor: grabbing;
}
</style>

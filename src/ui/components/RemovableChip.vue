<script setup lang="ts">
/** Pastille d'un élément relié (produit, concurrent), avec un bouton pour le retirer */
import Icon from './Icon.vue';
import { tr } from '../../shared/i18n';

defineProps<{ name: string; disabled?: boolean }>();
const emit = defineEmits<{ remove: [] }>();
</script>

<template>
  <span class="tag removable">
    <slot />
    <button
      type="button"
      :disabled="disabled"
      :aria-label="tr('Retirer {name}', { name })"
      :title="tr('Retirer')"
      @click="emit('remove')"
    >
      <Icon name="x" :size="14" />
    </button>
  </span>
</template>

<style scoped>
.removable {
  min-width: 0;
  max-width: 100%;
  min-height: 33px;
  padding: 0 5px 0 12px;
  border-radius: 17px;
  color: var(--text);
  font-size: var(--fs-14);
}

button {
  position: relative;
  display: grid;
  flex: none;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  color: var(--muted);
  cursor: pointer;
}

button:hover:not(:disabled) {
  color: var(--text);
}

/* 44 px au doigt, sans grossir la pastille */
@media (max-width: 860px) {
  button::after {
    position: absolute;
    inset: -10px;
    content: '';
  }
}
</style>

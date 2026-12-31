<script setup lang="ts">
/** `group` : plusieurs contrôles (éditeur de texte, pastilles). Pas de <label> autour : chacun porte déjà son nom. */
defineProps<{ label: string; hint?: string; wide?: boolean; group?: boolean }>();
</script>

<template>
  <component
    :is="group ? 'div' : 'label'"
    class="field"
    :style="wide ? { gridColumn: '1 / -1' } : undefined"
  >
    <span class="label">{{ label }}</span>
    <slot />
    <span v-if="hint" class="hint">{{ hint }}</span>
  </component>
</template>

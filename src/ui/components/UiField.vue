<script setup lang="ts">
/** `group`: several controls (text editor, pills). No <label> around them: each already carries its own name. */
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

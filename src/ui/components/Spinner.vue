<script setup lang="ts">
/** A spinning ring: something is in progress. Purely visual, the text next to it says what. */
withDefaults(defineProps<{ size?: number }>(), { size: 18 });
</script>

<template>
  <span class="spinner" :style="{ width: `${size}px`, height: `${size}px` }" aria-hidden="true" />
</template>

<style scoped>
.spinner {
  display: inline-block;
  flex: none;
  border: 2px solid var(--line-strong);
  border-top-color: var(--primary);
  border-radius: 50%;
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>

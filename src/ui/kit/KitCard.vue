<script setup lang="ts">
/** Un contour fin : un tableau ou un graphique garde son fond blanc */
defineProps<{ title?: string; text?: string }>();
</script>

<template>
  <section class="kit-card">
    <header v-if="title || $slots.actions" class="head">
      <div class="grow">
        <h2>{{ title }}</h2>
        <p v-if="text" class="muted small">{{ text }}</p>
      </div>
      <div v-if="$slots.actions" class="row"><slot name="actions" /></div>
    </header>
    <slot />
  </section>
</template>

<style scoped>
.kit-card {
  min-width: 0;
  padding: var(--s5);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
}

.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--s3);
  margin-bottom: var(--s4);
}

h2 {
  font-size: var(--fs-16);
  font-weight: 600;
}
</style>

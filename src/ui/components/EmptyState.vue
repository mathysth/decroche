<script setup lang="ts">
/** Nothing to show: the phone put down, one sentence, and something to carry on with */
import BrandMark from '../brand/BrandMark.vue';

defineProps<{ title: string; text?: string }>();
</script>

<template>
  <div class="empty">
    <BrandMark :size="58" :up="false" />
    <h2>{{ title }}</h2>
    <p v-if="text">{{ text }}</p>
    <div v-if="$slots.default" class="actions"><slot /></div>
  </div>
</template>

<style scoped>
.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 64px var(--s6);
  text-align: center;
}

.empty > svg {
  margin-bottom: var(--s4);
  color: var(--line-strong);
}

p {
  max-width: 44ch;
  color: var(--muted);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--s2);
  margin-top: var(--s4);
}
</style>

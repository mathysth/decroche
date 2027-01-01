<script setup lang="ts">
/** A text under its title: it reads like a page, is edited by clicking into it and saves on leaving */
import { ref, watch } from 'vue';

import RichTextEditor from '../components/ui/RichTextEditor.vue';

const props = withDefaults(
  defineProps<{
    title: string;
    placeholder: string;
    value: string | null;
    level?: 2 | 3;
    maxlength?: number;
    /** Without formatting */
    plain?: boolean;
  }>(),
  { level: 2, maxlength: 10_000 },
);
const emit = defineEmits<{ save: [value: string | null] }>();

/**
 * What was typed, until the server sends back the same text: neither the AI, a late response nor a failed save erases
 * it.
 */
const typed = ref<string | null>(null);
const isSaved = (text: string) => text.trim() === (props.value ?? '').trim();
watch(
  () => props.value,
  () => {
    if (typed.value !== null && isSaved(typed.value)) typed.value = null;
  },
);
function onBlur(text: string): void {
  if (isSaved(text)) typed.value = null;
  else emit('save', text.trim() || null);
}
</script>

<template>
  <section>
    <component :is="`h${level}`">{{ title }}</component>
    <RichTextEditor
      :model-value="typed ?? value ?? ''"
      :label="title"
      :placeholder="placeholder"
      :mode="plain ? 'plain' : 'rich'"
      :maxlength="maxlength"
      :rows="1"
      bare
      @update:model-value="typed = $event"
      @blur="onBlur"
    />
  </section>
</template>

<style scoped>
h2 {
  font-size: var(--fs-18);
  letter-spacing: -0.01em;
}
</style>

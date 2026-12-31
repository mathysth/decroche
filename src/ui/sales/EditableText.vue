<script setup lang="ts">
/** Un texte sous son titre : il se lit comme une page, se modifie en cliquant dedans et s'enregistre en sortant */
import { ref, watch } from 'vue';

import RichTextEditor from '../components/ui/RichTextEditor.vue';

const props = withDefaults(
  defineProps<{
    title: string;
    placeholder: string;
    value: string | null;
    level?: 2 | 3;
    maxlength?: number;
    /** Sans mise en forme */
    plain?: boolean;
  }>(),
  { level: 2, maxlength: 10_000 },
);
const emit = defineEmits<{ save: [value: string | null] }>();

/**
 * Ce qu'on a tapé, jusqu'à ce que le serveur renvoie le même texte : ni l'IA, ni une réponse en retard, ni un
 * enregistrement raté ne l'effacent.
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

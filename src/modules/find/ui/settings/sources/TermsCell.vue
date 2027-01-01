<script setup lang="ts">
/** A list of words saved at each addition. A word refused by the server stays on screen with the reason. */
import { ref } from 'vue';

import { ChipsInput } from '../../../../../sdk/components';
import { errorMessage, toast, tr } from '../../../../../sdk/ui';

const props = defineProps<{
  label: string;
  terms: string[];
  max: number;
  save: (terms: string[]) => Promise<void>;
}>();

/** What is visible, with a refused word if there is one; the server's response doesn't replace it */
const draft = ref(props.terms);
const error = ref('');

async function change(terms: string[]): Promise<void> {
  draft.value = terms;
  try {
    await props.save(terms);
    error.value = '';
    toast(tr('C’est noté'));
  } catch (e) {
    error.value = errorMessage(e);
  }
}
</script>

<template>
  <div class="cell column">
    <div class="label">
      {{ label }}
      <small v-if="error" class="refused" role="alert">{{ error }}</small>
    </div>
    <ChipsInput :model-value="draft" :label="label" :max="max" @update:model-value="change" />
  </div>
</template>

<style scoped>
.label .refused {
  color: var(--danger);
}
</style>

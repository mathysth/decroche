<script setup lang="ts">
/** What reading their site left unresolved: once checked, it disappears from the list */
import { computed, ref } from 'vue';

import { tr } from '../../../shared/i18n';
import { useLead } from '../../components/panel/context';
import { focusAt, removeWithUndo } from './lines';

const props = defineProps<{
  /** How reliable the reading is, from 0 to 1 */
  confidence: number;
}>();
const notes = defineModel<string[]>({ required: true });
const { lead } = useLead();

/** A record filled in by hand hasn't been read */
const trust = computed(() => {
  if (!lead.value?.collection) return '';
  const percent = Math.round(props.confidence * 100);
  return props.confidence < 0.5
    ? tr('I’m only {percent}% sure of what I read on their website: check everything.', {
        percent,
      })
    : tr('I’m {percent}% sure of what I read on their website.', { percent });
});

const root = ref<HTMLElement | null>(null);
function check(index: number): void {
  removeWithUndo(() => notes.value, index, tr('Checked'));
  void focusAt(root.value, 'button', index);
}
</script>

<template>
  <section v-if="notes.length || trust" ref="root" data-field="notes">
    <h2 v-if="notes.length" class="section-title">{{ tr('To check') }}</h2>
    <p v-if="trust" :class="confidence < 0.5 ? 'warn-text' : 'muted'">{{ trust }}</p>
    <ul v-if="notes.length" class="cells">
      <li v-for="(note, index) in notes" :key="index" class="cell">
        <span class="label">{{ note }}</span>
        <button
          type="button"
          class="btn sm"
          :aria-label="tr('Checked: {note}', { note })"
          @click="check(index)"
        >
          {{ tr('Checked') }}
        </button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.cells {
  margin-top: var(--s3);
}

.label {
  overflow-wrap: anywhere;
}
</style>

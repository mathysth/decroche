<script setup lang="ts">
/** Ce que la lecture de son site a laissé en suspens : une fois vérifié, ça disparaît de la liste */
import { computed, ref } from 'vue';

import { tr } from '../../../shared/i18n';
import { useLead } from '../../components/panel/context';
import { focusAt, removeWithUndo } from './lines';

const props = defineProps<{
  /** À quel point la lecture est sûre, de 0 à 1 */
  confidence: number;
}>();
const notes = defineModel<string[]>({ required: true });
const { lead } = useLead();

/** Une fiche remplie à la main n'a pas été lue */
const trust = computed(() => {
  if (!lead.value?.collection) return '';
  const percent = Math.round(props.confidence * 100);
  return props.confidence < 0.5
    ? tr('Je ne suis sûr qu’à {percent} % de ce que j’ai lu sur son site : relis tout.', {
        percent,
      })
    : tr('Je suis sûr à {percent} % de ce que j’ai lu sur son site.', { percent });
});

const root = ref<HTMLElement | null>(null);
function check(index: number): void {
  removeWithUndo(() => notes.value, index, tr('Vérifié'));
  void focusAt(root.value, 'button', index);
}
</script>

<template>
  <section v-if="notes.length || trust" ref="root" data-field="notes">
    <h2 v-if="notes.length" class="section-title">{{ tr('À vérifier') }}</h2>
    <p v-if="trust" :class="confidence < 0.5 ? 'warn-text' : 'muted'">{{ trust }}</p>
    <ul v-if="notes.length" class="cells">
      <li v-for="(note, index) in notes" :key="index" class="cell">
        <span class="label">{{ note }}</span>
        <button
          type="button"
          class="btn sm"
          :aria-label="tr('Vérifié : {note}', { note })"
          @click="check(index)"
        >
          {{ tr('Vérifié') }}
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

<script setup lang="ts">
/** What the AI needs to know: one click answers, and the box below takes any other answer */
import { ref } from 'vue';

import { Icon } from '../../../../sdk/components';
import { tr } from '../../../../sdk/ui';

import type { AppQuestion } from '../../shared/app';

const props = defineProps<{ questions: readonly AppQuestion[] }>();
const emit = defineEmits<{ answer: [text: string] }>();

const picked = ref<Record<number, string>>({});
/** Questions with nothing to click are answered in the box */
const clickable = props.questions.filter(({ choices }) => choices.length).length;

function pick(index: number, choice: string): void {
  if (props.questions.length === 1) return emit('answer', choice);
  if (picked.value[index] === choice) delete picked.value[index];
  else picked.value[index] = choice;
}
const send = () =>
  emit(
    'answer',
    props.questions
      .flatMap(({ question }, index) =>
        picked.value[index] ? `${question} ${picked.value[index]}` : [],
      )
      .join('\n'),
  );
</script>

<template>
  <div class="asked">
    <fieldset v-for="({ question, choices }, index) in questions" :key="index">
      <legend>{{ question }}</legend>
      <button
        v-for="choice in choices"
        :key="choice"
        type="button"
        class="btn sm"
        :aria-pressed="questions.length > 1 ? picked[index] === choice : undefined"
        @click="pick(index, choice)"
      >
        <Icon v-if="picked[index] === choice" name="check" :size="15" />{{ choice }}
      </button>
    </fieldset>
    <button
      v-if="questions.length > 1 && clickable"
      type="button"
      class="btn primary sm"
      :disabled="Object.keys(picked).length < clickable"
      @click="send"
    >
      {{ tr('Continuer') }}
    </button>
    <p class="muted small">{{ tr('Ou écris ta réponse en dessous.') }}</p>
  </div>
</template>

<style scoped>
.asked {
  display: grid;
  justify-items: start;
  gap: var(--s4);
  width: 100%;
}

fieldset {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

legend {
  margin-bottom: 8px;
  padding: 0;
  font-weight: 600;
  overflow-wrap: anywhere;
}

/* A long answer wraps instead of leaving the column */
fieldset .btn {
  height: auto;
  min-height: 34px;
  padding-block: 6px;
  text-align: left;
  white-space: normal;
}

fieldset .btn[aria-pressed='true'],
fieldset .btn[aria-pressed='true']:hover {
  background: var(--primary);
  color: var(--on-primary);
}
</style>

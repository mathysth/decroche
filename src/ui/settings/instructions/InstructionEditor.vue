<script setup lang="ts">
/**
 * One instruction. You write what you want in addition; the full text and rewriting it wait for a click. Nothing saves
 * on its own: a half-written text would go to the AI.
 */
import { computed, ref } from 'vue';

import {
  AI_EXTRA_MAX,
  AI_OVERRIDE_MAX,
  assemblePrompt,
  normalizeInstruction,
  type AiInstruction,
} from '../../../shared/ai-instructions';
import { tr } from '../../../shared/i18n';
import Icon from '../../components/Icon.vue';
import Fold from '../../components/Fold.vue';
import RichTextEditor from '../../components/ui/RichTextEditor.vue';
import { copyText } from '../../feedback';
import { formatDate } from '../../format';
import { useUnsaved } from '../../unsaved';
import type { Job } from './moments';

const props = defineProps<{
  instruction: AiInstruction;
  job: Job;
  learnedRules: string[];
  learnedRulesPage: string | null;
  saving: boolean;
}>();
const emit = defineEmits<{ save: [fields: Pick<AiInstruction, 'extra' | 'override'>] }>();

/** Filled only once: a server response does not erase what is typed during saving */
const extra = ref('');
const start = ref('');
function reset(): void {
  extra.value = props.instruction.extra ?? '';
  start.value = props.instruction.override ?? props.instruction.base;
}
reset();

const draft = computed(() => {
  const override = normalizeInstruction(start.value);
  return {
    extra: normalizeInstruction(extra.value),
    /** The same text as the app's is not a rewrite: it keeps following the app's updates */
    override: override === props.instruction.base.trim() ? null : override,
  };
});
const dirty = computed(
  () =>
    draft.value.extra !== props.instruction.extra ||
    draft.value.override !== props.instruction.override,
);
const tooLong = computed(
  () => extra.value.length > AI_EXTRA_MAX || start.value.length > AI_OVERRIDE_MAX,
);
const full = computed(() =>
  assemblePrompt({
    base: props.instruction.base,
    ...draft.value,
  }),
);
const learned = computed(() => (props.instruction.learnedRules ? props.learnedRules : []));

useUnsaved(() => dirty.value);
</script>

<template>
  <h2 class="section-title">{{ tr('Your instructions') }}</h2>
  <RichTextEditor
    v-model="extra"
    :label="tr('Your instructions')"
    :rows="6"
    :maxlength="AI_EXTRA_MAX"
    :placeholder="job.example"
  />
  <p class="muted small after">
    {{
      tr(
        'They come before everything else. Two things never change: it doesn’t make anything up, and it answers in the format it’s asked for.',
      )
    }}
    <template v-if="instruction.updatedAt">
      {{ tr('Changed on {date}.', { date: formatDate(instruction.updatedAt) }) }}
    </template>
  </p>

  <Fold v-if="learned.length" :title="tr('What it has learnt')" :count="learned.length">
    <ul class="learned">
      <li v-for="rule in learned" :key="rule">{{ rule }}</li>
    </ul>
    <p v-if="learnedRulesPage">
      <RouterLink :to="learnedRulesPage">{{ tr('Correct what it has learnt') }}</RouterLink>
    </p>
  </Fold>

  <Fold :title="tr('Everything it reads')">
    <div class="card">
      <p class="pre">{{ full }}</p>
    </div>
    <p v-if="learned.length" class="muted small after">
      {{ tr('Followed by what it has learnt.') }}
    </p>
    <button type="button" class="btn after" @click="copyText(full, tr('Copied'))">
      <Icon name="copy" :size="17" />{{ tr('Copy') }}
    </button>
  </Fold>

  <Fold :title="tr('Rewrite the original text')" :open="!!instruction.override">
    <p class="muted before">
      {{
        tr(
          'Your text replaces the app’s own, and the app won’t update it any more. Keep the answer format it asks for, and the ban on making things up.',
        )
      }}
    </p>
    <RichTextEditor
      v-model="start"
      :label="tr('Original text')"
      :rows="16"
      :maxlength="AI_OVERRIDE_MAX"
    />
    <button v-if="draft.override" type="button" class="btn after" @click="start = instruction.base">
      {{ tr('Go back to the app’s text') }}
    </button>
  </Fold>

  <div v-if="dirty" class="sticky-bar end">
    <button type="button" class="btn ghost" :disabled="saving" @click="reset">
      {{ tr('Cancel') }}
    </button>
    <button
      type="button"
      class="btn primary"
      :disabled="saving || tooLong"
      @click="emit('save', draft)"
    >
      {{ tr('Save') }}
    </button>
  </div>
</template>

<style scoped>
.section-title {
  margin-top: 0;
}

.after {
  margin-top: var(--s3);
}

.before {
  margin-bottom: var(--s3);
}

.learned {
  display: grid;
  gap: var(--s2);
  margin: 0 0 var(--s3);
  padding-left: var(--s5);
}

.card {
  max-height: 60vh;
  overflow-y: auto;
  overflow-wrap: anywhere;
}
</style>

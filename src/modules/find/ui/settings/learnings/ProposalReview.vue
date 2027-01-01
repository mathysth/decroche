<script setup lang="ts">
/**
 * What it has understood from your reasons: is it true? Untick what is wrong, correct the words, keep. Nothing changes
 * before that.
 */
import { computed, ref } from 'vue';

import { Fold, UiCheckbox } from '../../../../../sdk/components';
import { formatDate, formatMoney, plural, quoted, tr, useUnsaved } from '../../../../../sdk/ui';

import type { RuleChange, RuleProposal } from '../../../shared/types';

const props = defineProps<{ proposal: RuleProposal; busy: boolean }>();
const emit = defineEmits<{ keep: [changes: RuleChange[]]; discard: [] }>();

const GESTURE: Record<Exclude<RuleChange['action'], 'keep'>, string> = {
  new: tr('Add this rule'),
  update: tr('Change this rule'),
  remove: tr('Remove this rule'),
};

const proposed = () =>
  props.proposal.changes.flatMap((change) =>
    change.action === 'keep' ? [] : [{ ...change, action: change.action, on: true }],
  );
const changes = ref(proposed());
useUnsaved(() => JSON.stringify(changes.value) !== JSON.stringify(proposed()));
const same = props.proposal.changes.filter(({ action }) => action === 'keep');
const chosen = computed(() => changes.value.filter(({ on }) => on));
const unfinished = computed(() =>
  chosen.value.some(({ action, text }) => action !== 'remove' && !text.trim()),
);

const from = (change: RuleChange): string | undefined =>
  change.feedbackIds.length
    ? tr('Comes from {places}', {
        places: plural(change.feedbackIds.length, 'rejected place'),
      })
    : undefined;
</script>

<template>
  <section>
    <h2 class="section-title">{{ tr('Is this right?') }}</h2>
    <p v-if="proposal.summary">{{ proposal.summary }}</p>
    <p class="muted intro">
      {{
        changes.length
          ? tr('Untick what’s wrong, correct the words. Nothing changes until you keep it.')
          : tr('It has nothing to change: your rules already say all of this.')
      }}
      {{
        tr('It read your reasons on {date}, for {cost}.', {
          date: formatDate(proposal.createdAt),
          cost: formatMoney(proposal.costUsd),
        })
      }}
    </p>

    <ul v-if="changes.length" class="cells">
      <li v-for="(change, index) in changes" :key="index" class="cell column">
        <UiCheckbox v-model="change.on" :label="GESTURE[change.action]" :hint="from(change)" />
        <p v-if="change.action !== 'new' && change.previousText" class="body muted">
          {{
            change.action === 'update'
              ? tr('Before: {text}', { text: quoted(change.previousText) })
              : quoted(change.previousText)
          }}
        </p>
        <textarea
          v-if="change.action !== 'remove'"
          v-model="change.text"
          class="body"
          rows="2"
          maxlength="300"
          :disabled="!change.on"
          :aria-label="tr('Rule')"
        ></textarea>
        <p v-if="change.why" class="body muted">{{ change.why }}</p>
      </li>
    </ul>

    <Fold v-if="same.length" :title="tr('What doesn’t change')" :count="same.length">
      <ul class="same">
        <li v-for="change in same" :key="change.ruleId ?? change.text">{{ change.text }}</li>
      </ul>
    </Fold>
  </section>

  <div class="sticky-bar end">
    <button
      v-if="changes.length"
      type="button"
      class="btn ghost"
      :disabled="busy"
      @click="emit('discard')"
    >
      {{ tr('Discard') }}
    </button>
    <button
      type="button"
      class="btn primary"
      :disabled="busy || unfinished"
      @click="emit('keep', chosen)"
    >
      {{
        chosen.length
          ? tr('Keep {changes}', { changes: plural(chosen.length, 'change') })
          : tr('Change nothing')
      }}
    </button>
  </div>
</template>

<style scoped>
.intro {
  margin: var(--s2) 0 var(--s4);
}

/* Under the checkbox text, not under the checkbox */
.body {
  width: auto;
  margin-left: 30px;
  overflow-wrap: anywhere;
}

textarea {
  field-sizing: content;
}

.same {
  display: grid;
  gap: var(--s2);
  margin: 0;
  padding-left: var(--s5);
}

@media (max-width: 860px) {
  .body {
    margin-left: 0;
  }
}
</style>

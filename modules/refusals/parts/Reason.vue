<script setup>
/** A reason, like a conversation: what they tell you on the left, what you answer on the right */
import { computed } from 'vue';
import { ago, date, t } from 'decroche';

import { isWorking, LIMITS } from '../refusals.js';
import { saidIn } from '../store.js';
import Recontact from './Recontact.vue';

const props = defineProps({
  /** { reason, rows, trend } */
  voice: Object,
  /** The ones we can contact again, with their draft */
  candidates: Array,
});
const emit = defineEmits(['change', 'edit', 'merge', 'synthesis', 'recontacted']);

const reason = computed(() => props.voice.reason);
const reply = computed(() => reason.value.solutionText);
const solutionHint = computed(() => {
  if (!reply.value) return t('Write your reply first.');
  if (!reason.value.solutionAvailable) return t('I then show you those who already said no.');
  const day = date(reason.value.solutionAt, 'long');
  return props.candidates.length
    ? t('Since {day}.', { day })
    : t('Since {day}, and there is no one left to contact again.', { day });
});
const solved = (on) => ({
  solutionAvailable: on,
  solutionAt: on ? new Date().toISOString() : null,
});
/** Without an answer, there is no longer a solution to announce */
const saveReply = (text) =>
  emit('change', { solutionText: text || null, ...(!text && solved(false)) }, t('Noted'));

const MENU = [
  { key: 'edit', label: t('Edit'), hint: t('Its name, and when to pick it'), icon: 'edit' },
  { key: 'merge', label: t('Merge with another'), icon: 'merge' },
  { key: 'synthesis', label: t('Summary of this reason'), icon: 'sparkles' },
];
</script>

<template>
  <section class="thread" :aria-label="reason.name">
    <header>
      <h2 class="grow">{{ reason.name }}</h2>
      <Menu
        :items="MENU"
        icon="more"
        :aria-label="t('More actions')"
        align="end"
        button-class="btn ghost icon sm"
        @select="emit($event)"
      />
    </header>
    <p v-if="voice.trend" class="muted small">
      {{ t('{recent} in the last {days} days, {before} in the {days} days before.', voice.trend) }}
    </p>

    <div v-if="reason.status === 'proposed'" class="notice info">
      <p class="grow">
        {{ t('None of your reasons fitted, so I suggest this one.') }}
        {{ reason.description }}
      </p>
      <button type="button" class="btn sm" @click="emit('change', { status: 'active' }, t('Kept'))">
        {{ t('Keep') }}
      </button>
    </div>

    <ul v-if="voice.rows.length" class="list-plain said">
      <li v-for="row in voice.rows" :key="row.id">
        <p class="who">
          <ClientLink :id="row.clientId" :name="row.client.name" class="name" />
          <span class="muted small">{{
            [row.client.city, ago(row.refusedAt)].filter(Boolean).join(', ')
          }}</span>
        </p>
        <p>{{ saidIn(row) }}</p>
        <p v-if="isWorking(row)" class="muted small">{{ t('Looking for the reason…') }}</p>
        <details v-if="row.quote || row.summary">
          <summary class="muted small">{{ t('Your note') }}</summary>
          <RichText :value="row.note" />
        </details>
      </li>
    </ul>
    <p v-else class="muted">{{ t('No one in this period.') }}</p>

    <div class="answer" :class="{ empty: !reply }">
      <EditableText
        :title="t('What you reply')"
        :level="3"
        :placeholder="t('What you tell them when they give you this reason')"
        :value="reply"
        :maxlength="LIMITS.solution"
        plain
        @save="saveReply"
      />
    </div>
    <Switch
      :model-value="reason.solutionAvailable"
      :label="t('It’s fixed, we can contact them again')"
      :hint="solutionHint"
      :disabled="!reply"
      @update:model-value="emit('change', solved($event), t('Noted'))"
    />
    <Recontact
      v-if="candidates.length"
      :candidates="candidates"
      :reason-id="reason.id"
      @changed="emit('recontacted')"
    />
  </section>
</template>

<style scoped>
.thread {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s5);
  align-content: start;
}

header {
  display: flex;
  align-items: flex-start;
  gap: var(--s3);
}

h2 {
  font-size: var(--fs-24);
  overflow-wrap: anywhere;
}

.said {
  display: grid;
  gap: var(--s5);
}

li {
  max-width: 560px;
  overflow-wrap: anywhere;
}

.who {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 var(--s2);
}

.name {
  color: inherit;
  font-weight: 600;
}

summary {
  width: fit-content;
  cursor: pointer;
}

/* Your answer goes on the right, like a sent message; until it is written, only its outline */
.answer {
  width: min(560px, 88%);
  margin-left: auto;
  padding: 14px 18px;
  border-radius: var(--r-bubble) var(--r-bubble) var(--r-tail);
  background: var(--sent);
}

.answer.empty {
  background: none;
  box-shadow: inset 0 0 0 1.5px var(--line-strong);
}
</style>

<script setup lang="ts">
/** Une raison, comme une conversation : ce qu'ils te disent à gauche, ce que tu leur réponds à droite */
import { computed } from 'vue';

import {
  EditableText,
  Face,
  type MenuItem,
  RichTextView,
  UiMenu,
  UiSwitch,
} from '../../../sdk/components';
import { ago, dayInText, leads, quoted, tr, trServer } from '../../../sdk/ui';

import { THEME_SOLUTION_MAX, type RecontactCandidate, type RefusalRow } from '../shared/refusals';
import type { ReasonChange, Voice } from './reasons';
import RecontactList from './RecontactList.vue';

const props = defineProps<{ voice: Voice; candidates: readonly RecontactCandidate[] }>();
const emit = defineEmits<{
  change: [change: ReasonChange, done: string];
  edit: [];
  merge: [];
  synthesis: [];
  /** Un e-mail de recontact vient d'être écrit ou envoyé */
  recontacted: [];
}>();

const theme = computed(() => props.voice.theme);
const reply = computed(() => theme.value.solutionText);
const nameOf = ({ leadName, leadId }: RefusalRow) =>
  leadName ?? tr('Client n° {id}', { id: leadId });
const photoOf = ({ leadId }: RefusalRow) => leads.value.find(({ id }) => id === leadId)?.photo;
const waiting = ({ aiState }: RefusalRow) => aiState === 'pending' || aiState === 'running';
/** Ses mots exacts, sinon la phrase qui résume ta note */
const saidBy = (row: RefusalRow) =>
  row.quote ? quoted(row.quote) : (row.summary ?? row.originalNote);

const solutionHint = computed(() => {
  if (!reply.value) return tr('Écris d’abord ta réponse.');
  if (!theme.value.solutionAt) return tr('Je te montre alors ceux qui ont déjà dit non.');
  const day = dayInText(theme.value.solutionAt);
  return props.candidates.length
    ? tr('Depuis {day}.', { day })
    : tr('Depuis {day}, et il n’y a plus personne à recontacter.', { day });
});
/** Sans réponse, il n'y a plus de solution à annoncer */
const saveReply = (text: string | null) =>
  emit(
    'change',
    { solutionText: text, ...(!text && { solutionAvailable: false }) },
    tr('C’est noté'),
  );

const menu: MenuItem[] = [
  { key: 'edit', label: tr('Modifier'), hint: tr('Son nom, et quand la choisir'), icon: 'edit' },
  { key: 'merge', label: tr('Fusionner avec une autre'), icon: 'merge' },
  { key: 'synthesis', label: tr('Synthèse de cette raison'), icon: 'sparkles' },
];
function onMenu(key: string): void {
  if (key === 'edit') emit('edit');
  else if (key === 'merge') emit('merge');
  else emit('synthesis');
}
</script>

<template>
  <section class="thread" :aria-label="voice.label">
    <header>
      <h2 class="grow">{{ voice.label }}</h2>
      <UiMenu
        :items="menu"
        icon="more"
        :aria-label="tr('Autres actions')"
        align="end"
        button-class="btn ghost icon sm"
        @select="onMenu"
      />
    </header>
    <p v-if="voice.trend" class="muted small">{{ voice.trend }}</p>

    <div v-if="theme.status === 'pending'" class="notice info proposed">
      <p class="grow">
        {{ tr('Aucune de tes raisons ne convenait, alors je propose celle-ci.') }}
        {{ trServer(theme.description) }}
      </p>
      <button type="button" class="btn sm" @click="emit('change', { accept: true }, tr('Gardée'))">
        {{ tr('Garder') }}
      </button>
    </div>

    <ul class="list-plain said">
      <li v-for="row in voice.rows" :key="row.id">
        <Face :src="photoOf(row)" :name="nameOf(row)" :size="40" />
        <div class="grow">
          <p class="who">
            <RouterLink :to="`/clients/${row.leadId}`" class="name">{{ nameOf(row) }}</RouterLink>
            <span class="muted small">{{
              [row.city, ago(row.refusedAt)].filter(Boolean).join(', ')
            }}</span>
          </p>
          <p class="them">{{ saidBy(row) }}</p>
          <p v-if="waiting(row)" class="muted small">{{ tr('Je cherche la raison…') }}</p>
          <details v-if="row.quote || row.summary">
            <summary class="muted small">{{ tr('Ta note') }}</summary>
            <RichTextView :value="row.originalNote" />
          </details>
        </div>
      </li>
    </ul>
    <p v-if="!voice.rows.length" class="muted">{{ tr('Personne sur cette période.') }}</p>

    <div class="answer" :class="{ empty: !reply }">
      <EditableText
        :title="tr('Ce que tu réponds')"
        :level="3"
        :placeholder="tr('Ce que tu leur dis quand ils te donnent cette raison')"
        :value="reply"
        :maxlength="THEME_SOLUTION_MAX"
        plain
        @save="saveReply"
      />
    </div>
    <UiSwitch
      :model-value="theme.solutionAvailable"
      :label="tr('C’est réglé, on peut les recontacter')"
      :hint="solutionHint"
      :disabled="!reply"
      @update:model-value="emit('change', { solutionAvailable: $event }, tr('C’est noté'))"
    />
    <RecontactList
      v-if="candidates.length"
      :candidates="candidates"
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
  display: flex;
  gap: var(--s3);
}

.who {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 var(--s2);
  margin-bottom: 5px;
}

.name {
  font-weight: 600;
}

.name:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.them {
  max-width: 560px;
}

details {
  max-width: 560px;
  margin-top: 6px;
  overflow-wrap: anywhere;
}

summary {
  width: fit-content;
  cursor: pointer;
}

/* Ta réponse part à droite, comme un message envoyé ; tant qu'elle n'est pas écrite, seulement son contour */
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

@media (max-width: 860px) {
  .name {
    margin-block: -11px;
    padding-block: 11px;
  }
}
</style>

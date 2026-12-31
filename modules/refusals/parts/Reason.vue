<script setup>
/** Une raison, comme une conversation : ce qu'ils te disent à gauche, ce que tu leur réponds à droite */
import { computed } from 'vue';
import { ago, date, t } from 'decroche';

import { isWorking, LIMITS } from '../refusals.js';
import { saidIn } from '../store.js';
import Recontact from './Recontact.vue';

const props = defineProps({
  /** { reason, rows, trend } */
  voice: Object,
  /** Ceux qu'on peut recontacter, leur brouillon avec */
  candidates: Array,
});
const emit = defineEmits(['change', 'edit', 'merge', 'synthesis', 'recontacted']);

const reason = computed(() => props.voice.reason);
const reply = computed(() => reason.value.solutionText);
const solutionHint = computed(() => {
  if (!reply.value) return t('Écris d’abord ta réponse.');
  if (!reason.value.solutionAvailable) return t('Je te montre alors ceux qui ont déjà dit non.');
  const day = date(reason.value.solutionAt, 'long');
  return props.candidates.length
    ? t('Depuis le {day}.', { day })
    : t('Depuis le {day}, et il n’y a plus personne à recontacter.', { day });
});
const solved = (on) => ({
  solutionAvailable: on,
  solutionAt: on ? new Date().toISOString() : null,
});
/** Sans réponse, il n'y a plus de solution à annoncer */
const saveReply = (text) =>
  emit('change', { solutionText: text || null, ...(!text && solved(false)) }, t('C’est noté'));

const MENU = [
  { key: 'edit', label: t('Modifier'), hint: t('Son nom, et quand la choisir'), icon: 'edit' },
  { key: 'merge', label: t('Fusionner avec une autre'), icon: 'merge' },
  { key: 'synthesis', label: t('Synthèse de cette raison'), icon: 'sparkles' },
];
</script>

<template>
  <section class="thread" :aria-label="reason.name">
    <header>
      <h2 class="grow">{{ reason.name }}</h2>
      <Menu
        :items="MENU"
        icon="more"
        :aria-label="t('Autres actions')"
        align="end"
        button-class="btn ghost icon sm"
        @select="emit($event)"
      />
    </header>
    <p v-if="voice.trend" class="muted small">
      {{ t('{recent} ces {days} derniers jours, {before} les {days} jours d’avant.', voice.trend) }}
    </p>

    <div v-if="reason.status === 'proposed'" class="notice info">
      <p class="grow">
        {{ t('Aucune de tes raisons ne convenait, alors je propose celle-ci.') }}
        {{ reason.description }}
      </p>
      <button
        type="button"
        class="btn sm"
        @click="emit('change', { status: 'active' }, t('Gardée'))"
      >
        {{ t('Garder') }}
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
        <p v-if="isWorking(row)" class="muted small">{{ t('Je cherche la raison…') }}</p>
        <details v-if="row.quote || row.summary">
          <summary class="muted small">{{ t('Ta note') }}</summary>
          <RichText :value="row.note" />
        </details>
      </li>
    </ul>
    <p v-else class="muted">{{ t('Personne sur cette période.') }}</p>

    <div class="answer" :class="{ empty: !reply }">
      <EditableText
        :title="t('Ce que tu réponds')"
        :level="3"
        :placeholder="t('Ce que tu leur dis quand ils te donnent cette raison')"
        :value="reply"
        :maxlength="LIMITS.solution"
        plain
        @save="saveReply"
      />
    </div>
    <Switch
      :model-value="reason.solutionAvailable"
      :label="t('C’est réglé, on peut les recontacter')"
      :hint="solutionHint"
      :disabled="!reply"
      @update:model-value="emit('change', solved($event), t('C’est noté'))"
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
</style>

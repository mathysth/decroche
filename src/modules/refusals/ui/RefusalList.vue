<script setup lang="ts">
/** Des refus : qui, quand et ce qu'il a dit. Le nom ouvre sa conversation, pour l'appeler ou lui écrire. */
import { computed, ref } from 'vue';

import { RichTextView } from '../../../sdk/components';
import { ago, createSearch, quoted, tr, trServer } from '../../../sdk/ui';

import type { RefusalRow, RefusalSource } from '../shared/refusals';

const props = defineProps<{
  rows: readonly RefusalRow[];
  /** Noms des raisons, quand la liste les mélange */
  labels?: ReadonlyMap<number, string>;
}>();

const HOW: Record<RefusalSource, string> = {
  call: tr('au téléphone'),
  email_reply: tr('par e-mail'),
  manual: tr('noté à la main'),
};
const FIRST = 5;
/** Au-delà, chercher va plus vite que lire */
const SEARCH_FROM = 12;

const all = ref(false);
const query = ref('');
const find = computed(() =>
  createSearch(props.rows, (row) => ({
    name: row.leadName,
    city: row.city,
    details: [row.summary, row.originalNote, row.quote],
  })),
);
const found = computed(() => (query.value.trim() ? find.value(query.value) : props.rows));
const shown = computed(() => (all.value ? found.value : found.value.slice(0, FIRST)));

const waiting = ({ aiState }: RefusalRow) => aiState === 'pending' || aiState === 'running';
const factsOf = ({ city, source }: RefusalRow) => [city, HOW[source]].filter(Boolean).join(', ');
const labelsOf = ({ themeIds }: RefusalRow) =>
  themeIds.flatMap((id) => props.labels?.get(id) ?? []);
</script>

<template>
  <div>
    <input
      v-if="rows.length >= SEARCH_FROM"
      v-model="query"
      type="search"
      :placeholder="tr('Chercher un nom, une ville, un mot')"
      :aria-label="tr('Chercher dans ces refus')"
      autocomplete="off"
    />
    <ul class="list-plain">
      <li v-for="row in shown" :key="row.id">
        <p class="who">
          <RouterLink :to="`/clients/${row.leadId}`" class="name">{{
            row.leadName ?? tr('Client n° {id}', { id: row.leadId })
          }}</RouterLink>
          <span class="muted small grow">{{ factsOf(row) }}</span>
          <span class="muted small">{{ ago(row.refusedAt) }}</span>
        </p>
        <RichTextView :value="row.originalNote" />
        <div v-if="row.summary" class="review">
          <p class="muted small">
            {{ row.editedByHand ? tr('Reformulation corrigée') : tr('Reformulation IA') }}
          </p>
          <p>{{ row.summary }}</p>
        </div>
        <p v-if="row.quote" class="muted">{{ quoted(row.quote) }}</p>
        <p v-if="waiting(row)" class="muted small">{{ tr('Je cherche la raison…') }}</p>
        <p v-else-if="row.aiState === 'error'" class="danger-text small">
          {{ tr('Pas rangé : {error}', { error: trServer(row.aiError) ?? tr('erreur inconnue') }) }}
        </p>
        <p v-if="labelsOf(row).length" class="row reasons">
          <span v-for="label in labelsOf(row)" :key="label" class="tag">{{ label }}</span>
        </p>
      </li>
    </ul>
    <p v-if="!found.length" class="muted" role="status">{{ tr('Aucun refus avec ces mots.') }}</p>
    <button v-if="shown.length < found.length" type="button" class="link more" @click="all = true">
      {{ tr('Voir les {count} refus', { count: found.length }) }}
    </button>
  </div>
</template>

<style scoped>
.review {
  margin-top: var(--s2);
  padding: var(--s2) var(--s3);
  border-radius: var(--r);
  background: var(--sunken);
}

input {
  margin-bottom: var(--s2);
}

li {
  padding: 11px 0;
  overflow-wrap: anywhere;
}

li + li {
  border-top: 1px solid var(--line-soft);
}

.who {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 var(--s2);
}

.name {
  font-weight: 550;
}

.name:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.reasons {
  gap: var(--s1);
  margin-top: 6px;
}

.more {
  min-height: 44px;
}

@media (max-width: 860px) {
  /* Le nom se touche au pouce, sans rien écarter */
  .name {
    margin-block: -11px;
    padding-block: 11px;
  }
}
</style>

<script setup>
/** Ceux dont on ne sait pas pourquoi ils ont dit non : choisir la raison, ou l'écrire, sans quitter la page */
import { computed, ref } from 'vue';
import { core, t } from 'decroche';

import { isWorking } from '../refusals.js';
import { attempt, correct } from '../store.js';
import NoteDialog from './NoteDialog.vue';
import Person from './Person.vue';

const props = defineProps({
  /** Refus sans vraie raison, puis clients sans aucune note */
  vague: Array,
  silent: Array,
  reasons: Array,
});
const emit = defineEmits(['changed']);

const people = computed(() => [
  ...props.vague.map((row) => ({ client: row.client, row })),
  ...props.silent.map((client) => ({ client, row: null })),
]);
const WRITE = 'write';
const itemsOf = ({ row }) => [
  { key: WRITE, label: t('Écrire ce qu’il a dit'), icon: 'edit' },
  // Sans note, il n'y a rien à ranger sous une raison : il faut l'écrire
  ...(row ? props.reasons : []).map(({ id, name: label }, index) => ({
    key: String(id),
    label,
    separated: !index,
  })),
];

const writing = ref(null);
async function pick({ client, row }, key) {
  if (key === WRITE) writing.value = client;
  else if (await attempt(() => correct(row.id, { reasonIds: [Number(key)] }), t('Rangé')))
    emit('changed');
}
function saved() {
  writing.value = null;
  core.ui.toast({ text: t('C’est noté') });
  emit('changed');
}
</script>

<template>
  <section v-if="people.length">
    <h2>
      {{ t('{count} {count:client|clients} sans raison claire', { count: people.length }) }}
    </h2>
    <p class="muted">{{ t('Choisis la raison et ils rejoignent les autres.') }}</p>
    <ul class="list-plain">
      <Person v-for="person in people" :key="person.client.id" :client="person.client">
        <p class="muted note">{{ person.row?.note ?? t('Aucune note') }}</p>
        <p v-if="person.row && isWorking(person.row)" class="muted small">
          {{ t('Je cherche la raison…') }}
        </p>
        <p v-else-if="person.row?.failure" class="danger-text small">{{ person.row.failure }}</p>
        <template #action>
          <Menu
            :items="itemsOf(person)"
            :label="t('Dire pourquoi')"
            :aria-label="t('Dire pourquoi {name} a dit non', { name: person.client.name })"
            align="end"
            button-class="btn sm"
            @select="pick(person, $event)"
          />
        </template>
      </Person>
    </ul>
    <NoteDialog v-if="writing" :client="writing" @saved="saved" @close="writing = null" />
  </section>
</template>

<style scoped>
h2 {
  font-size: var(--fs-20);
}

ul {
  margin-top: var(--s2);
}

.note {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
</style>

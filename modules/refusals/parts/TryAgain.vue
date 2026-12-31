<script setup>
/** Ils ont dit non pour l'instant : ceux qu'on a promis de rappeler, puis ceux à qui il manque une date */
import { computed, ref } from 'vue';
import { core, date, t } from 'decroche';

import Person from './Person.vue';

const props = defineProps({
  /** Ceux qui ont dit non, et ceux dont le refus porte sur le moment */
  clients: Array,
  later: Array,
});
const emit = defineEmits(['changed']);

const people = computed(() => {
  const asked = new Map(props.later.map((row) => [row.clientId, row]));
  return props.clients
    .map((client) => ({
      client,
      at: [client.nextActionAt, client.emailDueAt].filter(Boolean).sort()[0] ?? null,
      why: asked.get(client.id)?.summary,
      asked: asked.has(client.id),
    }))
    .filter((person) => person.at || person.asked)
    .sort((a, b) => (a.at ?? '9999').localeCompare(b.at ?? '9999'));
});

const choosing = ref(null);
const at = ref('');
function choose(client) {
  choosing.value = client;
  at.value = '';
}
async function submit() {
  await core.clients.update({
    id: choosing.value.id,
    nextActionAt: new Date(at.value).toISOString(),
  });
  choosing.value = null;
  core.ui.toast({ text: t('C’est dans ton agenda') });
  emit('changed');
}
</script>

<template>
  <section v-if="people.length">
    <h2>{{ t('À retenter plus tard') }}</h2>
    <p class="muted">{{ t('Leur non portait sur le moment, pas sur toi.') }}</p>
    <ul class="list-plain">
      <Person v-for="{ client, at: day, why } in people" :key="client.id" :client="client">
        <p v-if="why" class="muted">{{ why }}</p>
        <template #action>
          <button type="button" class="btn sm" @click="choose(client)">
            {{ day ? date(day, 'weekdayShort') : t('Choisir une date') }}
          </button>
        </template>
      </Person>
    </ul>

    <Dialog
      v-if="choosing"
      :title="t('Quand retenter {name} ?', { name: choosing.name })"
      :hint="t('Il revient dans ton agenda ce jour-là.')"
      :submit-label="t('Choisir')"
      :disabled="!at"
      :submit="submit"
      @close="choosing = null"
    >
      <Field :label="t('Date et heure')">
        <input v-model="at" type="datetime-local" required />
      </Field>
    </Dialog>
  </section>
</template>

<style scoped>
h2 {
  font-size: var(--fs-20);
}

ul {
  margin-top: var(--s2);
}
</style>

<script setup lang="ts">
/** Chez un client : ce qu'un module suit pour lui, et de quoi en ajouter */
import { computed, ref, watch } from 'vue';

import { Icon } from '../../../sdk/components';
import { api, errorMessage, leadName, tr, useLead } from '../../../sdk/ui';

import { activeFields, fieldsOf } from '../shared/definition';
import { PAGE_SIZE, type Entry } from '../shared/entries';
import EntryDialog from './EntryDialog.vue';
import FieldValue from './FieldValue.vue';
import { customModule, pageOf } from './modules';

const props = defineProps<{ id: string }>();
const { id: leadId, lead } = useLead();
const module = computed(() => customModule(props.id));
const entries = ref<Entry[] | null>(null);
const error = ref('');
const adding = ref(false);

async function load(): Promise<void> {
  const id = leadId.value;
  error.value = '';
  try {
    const list = await api.get<Entry[]>(`/leads/${id}/modules/custom/${props.id}`);
    if (id === leadId.value) entries.value = list;
  } catch (e) {
    if (id === leadId.value) error.value = errorMessage(e);
  }
}
watch(
  leadId,
  () => {
    entries.value = null;
    void load();
  },
  { immediate: true },
);

/** À côté du nom : les deux premières colonnes remplies, sans le client qu'on regarde */
const shown = computed(() =>
  module.value
    ? activeFields(module.value).filter(
        ({ id, type, listed }) => listed && id !== 'title' && type !== 'client',
      )
    : [],
);
const facts = (entry: Entry) =>
  shown.value.filter(({ id }) => entry.values[id] !== undefined).slice(0, 2);
const start = computed(() => {
  const [field] = module.value ? fieldsOf(module.value, 'client') : [];
  return field && lead.value
    ? { [field.id]: { id: lead.value.id, name: leadName(lead.value) } }
    : {};
});
</script>

<template>
  <div v-if="module" class="own">
    <div class="head">
      <h2>{{ module.name }}</h2>
      <button
        type="button"
        class="btn sm"
        :aria-label="tr('Ajouter dans {name}', { name: module.name })"
        @click="adding = true"
      >
        <Icon name="plus" :size="16" />{{ tr('Ajouter') }}
      </button>
    </div>
    <p v-if="error" class="muted small">
      {{ error }}
      <button type="button" class="link" @click="load">{{ tr('Réessayer') }}</button>
    </p>
    <span v-else-if="!entries" class="skeleton" aria-busy="true"></span>
    <p v-else-if="!entries.length" class="muted small">{{ tr('Rien pour ce client.') }}</p>
    <ul v-else class="list-plain">
      <li v-for="entry in entries" :key="entry.id">
        <RouterLink :to="`${pageOf(id)}/${entry.id}`">
          <span class="name">{{ entry.values.title }}</span>
          <span v-if="facts(entry).length" class="facts muted small">
            <FieldValue
              v-for="field in facts(entry)"
              :key="field.id"
              :field="field"
              :value="entry.values[field.id]"
              short
            />
          </span>
        </RouterLink>
      </li>
    </ul>
    <RouterLink v-if="entries?.length === PAGE_SIZE" :to="pageOf(id)" class="link small">{{
      tr('Tout voir')
    }}</RouterLink>

    <EntryDialog
      v-if="adding"
      :module="module"
      :start="start"
      @saved="
        adding = false;
        load();
      "
      @close="adding = false"
    />
  </div>
</template>

<style scoped>
.own {
  display: grid;
  gap: var(--s2);
  min-width: 0;
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--s3);
}

h2 {
  min-width: 0;
  font-size: var(--fs-18);
  overflow-wrap: anywhere;
}

li + li {
  border-top: 1px solid var(--line-soft);
}

li a {
  display: grid;
  gap: 2px;
  min-height: 44px;
  align-content: center;
  margin: 0 -8px;
  padding: 7px 8px;
  border-radius: var(--r-sm);
}

li a:hover {
  background: var(--hover);
}

.name {
  font-weight: 550;
  overflow-wrap: anywhere;
}

.facts {
  display: flex;
  flex-wrap: wrap;
  gap: 2px var(--s3);
  min-width: 0;
}
</style>

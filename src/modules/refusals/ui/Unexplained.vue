<script setup lang="ts">
/** Ceux dont on ne sait pas pourquoi ils ont dit non : choisir la raison, ou l'écrire, sans quitter la page */
import { computed } from 'vue';

import { Face, type MenuItem, UiMenu } from '../../../sdk/components';
import { api, ask, leadName, leads, STATUS_NOTE_MAX, tr } from '../../../sdk/ui';

import type { RefusalRow } from '../shared/refusals';
import type { Voice } from './reasons';

const props = defineProps<{
  vague: readonly RefusalRow[];
  /** Clients sans aucune note */
  silent: readonly number[];
  voices: readonly Voice[];
}>();
const emit = defineEmits<{ run: [action: () => Promise<unknown>, done: string] }>();

const WRITE = 'write';
const clients = computed(() => {
  const byId = new Map(leads.value.map((lead) => [lead.id, lead]));
  return [
    ...props.vague.map((row) => ({ leadId: row.leadId, row })),
    ...props.silent.map((leadId) => ({ leadId, row: null })),
  ].flatMap(({ leadId, row }) => {
    const lead = byId.get(leadId);
    return lead ? [{ lead, row, name: leadName(lead) }] : [];
  });
});
type Client = (typeof clients.value)[number];

const items = ({ row }: Client): MenuItem[] => [
  { key: WRITE, label: tr('Écrire ce qu’il a dit'), icon: 'edit' },
  // Sans note, il n'y a rien à ranger sous une raison : il faut l'écrire
  ...(row
    ? props.voices.map(({ theme, label }, index) => ({
        key: String(theme.id),
        label,
        separated: !index,
      }))
    : []),
];
async function pick({ lead, row, name }: Client, key: string): Promise<void> {
  if (key !== WRITE) {
    if (row)
      emit(
        'run',
        () => api.patch(`/modules/refusals/reasons/${row.id}`, { themeIds: [Number(key)] }),
        tr('Rangé'),
      );
    return;
  }
  const note = await ask({
    title: tr('Pourquoi {name} a dit non ?', { name }),
    input: { label: tr('Ce qu’il t’a dit'), value: '', maxLength: STATUS_NOTE_MAX },
    confirmLabel: tr('Garder'),
  });
  if (note?.trim())
    emit(
      'run',
      () => api.post(`/leads/${lead.id}/modules/refusals`, { note: note.trim() }),
      tr('C’est noté'),
    );
}
</script>

<template>
  <section v-if="clients.length">
    <h2>
      {{ tr('{count} {count:client|clients} sans raison claire', { count: clients.length }) }}
    </h2>
    <p class="muted">{{ tr('Choisis la raison et ils rejoignent les autres.') }}</p>
    <ul class="list-plain">
      <li v-for="client in clients" :key="client.lead.id">
        <Face :src="client.lead.photo" :name="client.name" :size="40" />
        <div class="grow text">
          <RouterLink :to="`/clients/${client.lead.id}`" class="name">{{ client.name }}</RouterLink>
          <p class="muted note">{{ client.row?.originalNote ?? tr('Aucune note') }}</p>
        </div>
        <UiMenu
          :items="items(client)"
          align="end"
          :aria-label="tr('Dire pourquoi {name} a dit non', { name: client.name })"
          @select="pick(client, $event)"
        >
          <template #trigger="{ open, toggle }">
            <button
              type="button"
              class="btn sm"
              aria-haspopup="menu"
              :aria-expanded="open"
              :aria-label="tr('Dire pourquoi {name} a dit non', { name: client.name })"
              @click="toggle"
            >
              {{ tr('Dire pourquoi') }}
            </button>
          </template>
        </UiMenu>
      </li>
    </ul>
  </section>
</template>

<style scoped>
h2 {
  font-size: var(--fs-20);
}

ul {
  margin-top: var(--s2);
}

li {
  display: flex;
  align-items: center;
  gap: var(--s3);
  padding: 11px 0;
}

li + li {
  border-top: 1px solid var(--line-soft);
}

.text {
  min-width: 0;
}

.name {
  font-weight: 600;
}

.name:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.note {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow-wrap: anywhere;
}
</style>

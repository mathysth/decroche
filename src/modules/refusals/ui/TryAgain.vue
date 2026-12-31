<script setup lang="ts">
/** Ils ont dit non pour l'instant : ceux qu'on a promis de rappeler, puis ceux à qui il manque une date */
import { computed } from 'vue';

import { Face } from '../../../sdk/components';
import {
  api,
  ask,
  capitalize,
  dayInText,
  errorMessage,
  leadName,
  leads,
  toast,
  tr,
  upsertLead,
} from '../../../sdk/ui';
import type { LeadDetail } from '../../../sdk/ui';

import type { RefusalRow } from '../shared/refusals';

const props = defineProps<{
  /** Refus qui portent sur le moment, pas sur l'offre */
  later: readonly RefusalRow[];
}>();

const list = computed(() => {
  const asked = new Map(props.later.map((row) => [row.leadId, row]));
  return leads.value
    .filter(({ role }) => role === 'pas_interesse')
    .map((lead) => ({
      lead,
      at: [lead.nextActionAt, lead.emailDueAt].filter((date) => !!date).sort()[0] ?? null,
      why: asked.get(lead.id)?.summary ?? null,
      asked: asked.has(lead.id),
    }))
    .filter(({ at, asked: wanted }) => at || wanted)
    .sort((a, b) => (a.at ?? '9999').localeCompare(b.at ?? '9999'));
});

async function choose(id: number, name: string): Promise<void> {
  const value = await ask({
    title: tr('Quand retenter {name} ?', { name }),
    message: tr('Il revient dans ton agenda ce jour-là.'),
    confirmLabel: tr('Choisir'),
    dateTime: { label: tr('Date et heure') },
  });
  if (!value) return;
  try {
    upsertLead(
      await api.patch<LeadDetail>(`/leads/${id}`, { nextActionAt: new Date(value).toISOString() }),
    );
    toast(tr('C’est dans ton agenda'));
  } catch (error) {
    toast(errorMessage(error), 'danger');
  }
}
</script>

<template>
  <section v-if="list.length">
    <h2>{{ tr('À retenter plus tard') }}</h2>
    <p class="muted">{{ tr('Leur non portait sur le moment, pas sur toi.') }}</p>
    <ul class="list-plain">
      <li v-for="{ lead, at, why } in list" :key="lead.id">
        <Face :src="lead.photo" :name="leadName(lead)" :size="40" />
        <div class="grow text">
          <RouterLink :to="`/clients/${lead.id}`" class="name">{{ leadName(lead) }}</RouterLink>
          <p v-if="why" class="muted">{{ why }}</p>
        </div>
        <button type="button" class="btn sm" @click="choose(lead.id, leadName(lead))">
          {{ at ? capitalize(dayInText(at)) : tr('Choisir une date') }}
        </button>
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
  overflow-wrap: anywhere;
}

.name {
  font-weight: 600;
}

.name:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
</style>

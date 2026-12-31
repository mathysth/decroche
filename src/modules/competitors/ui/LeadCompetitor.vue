<script setup lang="ts">
/** Concurrents d'un client dans sa fiche, avec ce qu'il paie chez chacun */
import { computed } from 'vue';

import { api, type LeadDetail, tr, useLead } from '../../../sdk/ui';

import type { LeadCompetitorPrice } from '../shared/competitors';
import { linkedTo, loadCompetitors, type CompetitorChange } from './competitors';
import CompetitorPicker from './CompetitorPicker.vue';
import PaidPrice from './LeadCompetitorPrice.vue';

const { id, lead, busy, act } = useLead();
const own = computed(() => `/leads/${id.value}/modules/competitors`);
const ids = computed(() => (lead.value ? linkedTo(lead.value).ids : []));
const prices = computed(
  () =>
    (lead.value?.modules.competitors as { prices: LeadCompetitorPrice[] } | undefined)?.prices ??
    [],
);

async function call(action: () => Promise<LeadDetail>, success?: string): Promise<boolean> {
  const done = await act('competitors', action, success);
  // La liste dit combien de clients a chaque concurrent
  if (done) void loadCompetitors().catch(() => undefined);
  return done;
}
const change = (value: CompetitorChange) =>
  void call(() => api.patch<LeadDetail>(own.value, value));
</script>

<template>
  <CompetitorPicker :ids="ids" :disabled="!!busy" @change="change">
    <template #extra="{ competitor }">
      <PaidPrice
        :key="id"
        :name="competitor.name"
        :last="prices.find((price) => price.competitorId === competitor.id)"
        :start-open="ids.length === 1"
        :disabled="!!busy"
        :save="
          (price) =>
            call(
              () =>
                api.post<LeadDetail>(`${own}/prices`, { ...price, competitorId: competitor.id }),
              tr('Prix noté chez {name}', { name: competitor.name }),
            )
        "
      />
    </template>
  </CompetitorPicker>
</template>

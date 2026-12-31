<script setup lang="ts">
/** Une fenêtre de Décroche ouverte par un module : `done` rend la réponse, null si la personne ferme */
import {
  AddClientDialog,
  PaymentDialog,
  PickClientDialog,
  SaleDialog,
  SellerDialog,
} from '../../../sdk/components';
import { api, leadName, upsertLead, type LeadDetail, type Sale } from '../../../sdk/ui';

import type { Asked } from './asked';

defineProps<{ asked: Asked }>();
const emit = defineEmits<{ done: [answer: unknown] }>();

async function sold({ id, leadId }: Sale): Promise<void> {
  emit('done', { id });
  // Sa fiche et la liste connaissent la vente ; ne pas pouvoir les relire n'y change rien
  const lead = await api.get<LeadDetail>(`/leads/${leadId}`).catch(() => null);
  if (lead) upsertLead(lead);
}
</script>

<template>
  <PickClientDialog
    v-if="asked.kind === 'client'"
    :title="asked.title"
    @pick="emit('done', { id: $event.id, name: leadName($event), email: $event.email })"
    @close="emit('done', null)"
  />
  <AddClientDialog
    v-else-if="asked.kind === 'new-client'"
    :start="asked.start"
    @close="emit('done', null)"
  />
  <SaleDialog
    v-else-if="asked.kind === 'sale'"
    :lead-id="asked.lead.id"
    :client-name="leadName(asked.lead)"
    :sale="null"
    :title="asked.title"
    :submit-label="asked.yes"
    :plan="asked.lead.salesPlan"
    @saved="sold"
    @close="emit('done', null)"
  />
  <PaymentDialog
    v-else-if="asked.kind === 'payment'"
    :sale="asked.sale"
    @saved="emit('done', true)"
    @close="emit('done', false)"
  />
  <SellerDialog
    v-else
    :seller="asked.seller"
    @saved="emit('done', true)"
    @close="emit('done', false)"
  />
</template>

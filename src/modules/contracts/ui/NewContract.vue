<script setup lang="ts">
/**
 * Un contrat part d'une vente : on choisit le client, puis une de ses ventes sans contrat, ou on note ce qu'il achète. Le
 * contrat s'ouvre ensuite, déjà rempli.
 */
import { ref } from 'vue';
import { useRouter } from 'vue-router';

import {
  FormDialog,
  PickClientDialog,
  SaleDialog,
  UiField,
  UiSelect,
} from '../../../sdk/components';
import {
  api,
  errorMessage,
  leadName,
  type LeadSummary,
  lineTotals,
  type Sale,
  toast,
  totalsText,
  tr,
  upsertLead,
  type LeadDetail,
} from '../../../sdk/ui';

import { contractOf } from '../shared/contracts';

const emit = defineEmits<{ close: [] }>();
const router = useRouter();

const buyer = ref<LeadSummary | null>(null);
/** Ses ventes encore sans contrat ; vide : il n'y a rien à choisir */
const sales = ref<Sale[]>([]);
const NEW = 0;
const chosen = ref<number>(NEW);
const step = ref<'client' | 'sale' | 'new'>('client');

async function pick(lead: LeadSummary): Promise<void> {
  try {
    const all = await api.get<Sale[]>('/sales');
    sales.value = all.filter(
      (sale) => sale.leadId === lead.id && sale.status !== 'lost' && !contractOf(sale),
    );
  } catch (e) {
    toast(errorMessage(e), 'danger');
    return;
  }
  buyer.value = lead;
  chosen.value = sales.value[0]?.id ?? NEW;
  step.value = sales.value.length ? 'sale' : 'new';
}

const nameOf = (sale: Sale): string => sale.lines.map(({ label }) => label).join(', ');
function open(id: number): void {
  emit('close');
  void router.push(`/sales/contracts/${id}`);
}
async function next(): Promise<void> {
  if (chosen.value === NEW) step.value = 'new';
  else open(chosen.value);
}
async function sold(sale: Sale): Promise<void> {
  open(sale.id);
  // Sa fiche et la liste connaissent la vente ; ne pas pouvoir les relire ne change rien au contrat
  const lead = await api.get<LeadDetail>(`/leads/${sale.leadId}`).catch(() => null);
  if (lead) upsertLead(lead);
}
</script>

<template>
  <PickClientDialog
    v-if="step === 'client'"
    :title="tr('Le contrat est pour qui ?')"
    @pick="pick"
    @close="emit('close')"
  />
  <FormDialog
    v-else-if="step === 'sale' && buyer"
    :title="tr('Que couvre le contrat ?')"
    :hint="leadName(buyer)"
    :submit-label="tr('Continuer')"
    :submit="next"
    @close="emit('close')"
  >
    <UiField :label="tr('Une vente')" group>
      <UiSelect
        v-model="chosen"
        :options="[
          ...sales.map((sale) => ({
            value: sale.id,
            label: nameOf(sale),
            hint: totalsText(lineTotals(sale.lines)),
          })),
          { value: NEW, label: tr('Autre chose : noter une vente') },
        ]"
        :aria-label="tr('Une vente')"
      />
    </UiField>
  </FormDialog>
  <SaleDialog
    v-else-if="buyer"
    :lead-id="buyer.id"
    :client-name="leadName(buyer)"
    :sale="null"
    :title="tr('Que couvre le contrat ?')"
    :submit-label="tr('Continuer')"
    :plan="buyer.salesPlan"
    @saved="sold"
    @close="emit('close')"
  />
</template>

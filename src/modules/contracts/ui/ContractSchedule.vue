<script setup lang="ts">
import { computed } from 'vue';

import {
  formatDate,
  formatShortCents,
  localDay,
  type QuoteContent,
  type SalePayment,
  tr,
} from '../../../sdk/ui';

import { trackContract, type ContractTerms, type InstallmentKind } from '../shared/contracts';

const props = defineProps<{
  contract: ContractTerms;
  content: QuoteContent;
  payments: SalePayment[];
  accepted: boolean;
}>();
const labels: Record<InstallmentKind, string> = {
  deposit: tr('Acompte'),
  balance: tr('Solde'),
  once: tr('Paiement unique'),
  monthly: tr('Mensualité'),
  yearly: tr('Échéance annuelle'),
};
const asOf = localDay();
const rows = computed(() => trackContract(props.contract, props.content, props.payments, asOf));
const due = computed(() =>
  rows.value
    .filter(({ dueOn }) => dueOn <= asOf)
    .reduce((sum, { remainingCents }) => sum + remainingCents, 0),
);
const received = computed(() => rows.value.reduce((sum, { paidCents }) => sum + paidCents, 0));
</script>

<template>
  <section v-if="rows.length" class="schedule">
    <h3>{{ tr('Échéancier') }}</h3>
    <p v-if="accepted" class="muted small">
      {{
        tr('{received} reçus · {due} dus à ce jour', {
          received: formatShortCents(received),
          due: formatShortCents(due),
        })
      }}
    </p>
    <div class="tbl-wrap">
      <table class="tbl">
        <thead>
          <tr>
            <th scope="col">{{ tr('Échéance') }}</th>
            <th scope="col">{{ tr('Paiement') }}</th>
            <th scope="col">{{ tr('Montant') }}</th>
            <th v-if="accepted" scope="col">{{ tr('Reste à payer') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="`${row.kind}-${row.dueOn}`">
            <td>{{ formatDate(row.dueOn) }}</td>
            <td>{{ labels[row.kind] }}</td>
            <td class="num">{{ formatShortCents(row.amountCents) }}</td>
            <td
              v-if="accepted"
              class="num"
              :class="{ 'danger-text': row.remainingCents && row.dueOn < asOf }"
            >
              {{ row.remainingCents ? formatShortCents(row.remainingCents) : tr('Réglé') }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.schedule {
  display: grid;
  gap: var(--s2);
  min-width: 0;
}
.schedule .tbl-wrap {
  max-height: 45vh;
}
</style>

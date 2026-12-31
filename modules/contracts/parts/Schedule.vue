<script setup>
/** Les échéances d'un contrat. `sale` : il est accepté, et la vente dit ce qui est déjà payé. */
import { computed } from 'vue';
import { date, money, t, today } from 'decroche';

import { installments } from '../contracts.js';
import { KIND_LABELS } from '../texts.js';

const props = defineProps({
  contract: { type: Object, required: true },
  sale: { type: Object, default: null },
});
const plan = computed(() => props.sale?.plan ?? null);
const rows = computed(() =>
  installments(props.contract).map((row, at) => ({
    ...row,
    left: row.amountCents - (plan.value?.[at]?.paidCents ?? 0),
  })),
);
const received = computed(() =>
  rows.value.reduce((sum, { amountCents, left }) => sum + amountCents - left, 0),
);
</script>

<template>
  <section v-if="rows.length">
    <h2 class="section-title">{{ t('Échéancier') }}</h2>
    <p v-if="plan" class="muted">
      {{
        t('{received} reçus, {due} dus à ce jour', {
          received: money(received) || money(0),
          due: money(sale.dueCents),
        })
      }}
    </p>
    <div class="tbl-wrap">
      <table class="tbl">
        <thead>
          <tr>
            <th>{{ t('Échéance') }}</th>
            <th>{{ t('Paiement') }}</th>
            <th class="right">{{ t('Montant') }}</th>
            <th v-if="plan" class="right">{{ t('Reste à payer') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="`${row.kind}-${row.dueOn}`">
            <td>{{ date(row.dueOn) }}</td>
            <td>{{ KIND_LABELS[row.kind] }}</td>
            <td class="right num">{{ money(row.amountCents) }}</td>
            <td
              v-if="plan"
              class="right num"
              :class="{ 'danger-text': row.left && row.dueOn < today() }"
            >
              {{ row.left ? money(row.left) : t('Réglé') }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.tbl-wrap {
  max-height: 45vh;
}
</style>

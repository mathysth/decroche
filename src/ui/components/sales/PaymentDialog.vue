<script setup lang="ts">
/** Payment received, noted by hand */
import { computed, reactive } from 'vue';

import { tr } from '../../../shared/i18n';
import { depositCents, parseEuros, saleTotals, type Sale } from '../../../shared/sales';
import { api } from '../../api';
import { formatShortCents } from '../../format';
import { eurosInput, latestDay, leftText, localDay } from '../../sales';
import FormDialog from '../FormDialog.vue';
import UiField from '../UiField.vue';
import UiSegmented from '../ui/UiSegmented.vue';

const props = defineProps<{ sale: Sale }>();
const emit = defineEmits<{ saved: [sale: Sale]; close: [] }>();

type Target = 'once' | 'recurring';

const totals = saleTotals(props.sale);
const hasOnce = totals.onceCents > 0;
const hasRecurring = totals.monthlyCents + totals.yearlyCents > 0;
const leftCents = Math.max(0, totals.onceCents - totals.paidOnceCents);
const firstCents =
  totals.paidOnceCents === 0 ? depositCents(totals.onceCents, props.sale.depositPercent) : 0;

/** Expected amount: the deposit first, then the rest; for a subscription, one installment */
function expected(target: Target): string {
  const cents =
    target === 'recurring' ? totals.monthlyCents || totals.yearlyCents : firstCents || leftCents;
  return cents > 0 ? eurosInput(cents) : '';
}
const start: Target = hasRecurring && leftCents === 0 ? 'recurring' : 'once';
const form = reactive({ target: start, amount: expected(start), paidOn: localDay(), note: '' });
const targets: { value: Target; label: string }[] = [
  { value: 'once', label: tr('One-off amount') },
  { value: 'recurring', label: tr('Subscription') },
];
function setTarget(target: Target): void {
  form.target = target;
  form.amount = expected(target);
}

/** Deposit or all at once: the two likeliest amounts, in one action */
const usual =
  firstCents > 0 && firstCents < leftCents
    ? [
        { label: tr('The deposit'), cents: firstCents },
        { label: tr('Everything'), cents: leftCents },
      ]
    : [];

const cents = computed(() => parseEuros(form.amount));
async function submit(): Promise<void> {
  const sale = await api.post<Sale>(`/sales/${props.sale.id}/payments`, {
    amountCents: cents.value,
    recurring: form.target === 'recurring',
    paidOn: form.paidOn,
    note: form.note.trim() || null,
  });
  emit('saved', sale);
}
</script>

<template>
  <FormDialog
    :title="tr('Payment from {name}', { name: sale.clientName })"
    :hint="hasOnce ? leftText(totals) : undefined"
    :submit-label="tr('Record the payment')"
    :disabled="!cents || !form.paidOn"
    :submit="submit"
    @close="emit('close')"
  >
    <UiSegmented
      v-if="hasOnce && hasRecurring"
      :model-value="form.target"
      :options="targets"
      :label="tr('This payment settles')"
      @update:model-value="setTarget"
    />
    <UiField :label="tr('Amount (€)')">
      <input
        v-model="form.amount"
        inputmode="decimal"
        autocomplete="off"
        :aria-invalid="form.amount !== '' && cents === null"
      />
    </UiField>
    <div v-if="form.target === 'once' && usual.length" class="chips">
      <button
        v-for="choice in usual"
        :key="choice.label"
        type="button"
        class="chip sm"
        :aria-pressed="cents === choice.cents"
        @click="form.amount = eurosInput(choice.cents)"
      >
        {{ choice.label }}<span class="count">{{ formatShortCents(choice.cents) }}</span>
      </button>
    </div>
    <UiField :label="tr('Received on')">
      <input v-model="form.paidOn" type="date" :max="latestDay()" required />
    </UiField>
    <UiField :label="tr('Note (optional)')">
      <input
        v-model="form.note"
        maxlength="500"
        autocomplete="off"
        :placeholder="tr('For example: deposit, bank transfer')"
      />
    </UiField>
  </FormDialog>
</template>

<style scoped>
/* The suggested amounts stay right by the field they fill */
.chips {
  margin-top: calc(-1 * var(--s2));
}
</style>

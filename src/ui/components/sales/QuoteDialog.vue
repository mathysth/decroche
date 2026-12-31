<script setup lang="ts">
/** Nouveau devis : coordonnées du client, validité et précisions ; les lignes viennent de la vente */
import { computed, ref } from 'vue';

import { tr } from '../../../shared/i18n';
import {
  type QuoteClient,
  type QuoteContent,
  type QuoteSeller,
  type Sale,
  type SaleQuote,
} from '../../../shared/sales';
import { api } from '../../api';
import FormDialog from '../FormDialog.vue';
import UiField from '../UiField.vue';
import { quoteBody, quoteDays, quoteDraft } from './quote-draft';
import LiveQuoteSheet from './LiveQuoteSheet.vue';
import {
  draftTotals,
  lineDraft,
  readDeposit,
  readSaleLines,
  readTotalDiscount,
} from './sale-lines';

const props = defineProps<{
  sale: Sale;
  client: QuoteClient;
  seller: QuoteSeller;
  original?: SaleQuote & { content: QuoteContent };
}>();
const emit = defineEmits<{ saved: [sale: Sale]; close: [] }>();

const original = props.original?.content;
const form = ref(quoteDraft(original?.client ?? props.client));
if (props.original && original) {
  const validFor = Date.parse(props.original.validUntil) - Date.parse(props.original.issuedOn);
  if (validFor > 0) form.value.validDays = String(Math.min(365, validFor / 86_400_000));
  form.value.details = original.details ?? '';
}

const drafts = ref((original?.lines ?? props.sale.lines).map(lineDraft));
const deposit = ref(String(original?.depositPercent ?? props.sale.depositPercent));
const totalDiscount = ref(readTotalDiscount(original?.lines ?? props.sale.lines));
const lines = computed(() => readSaleLines(drafts.value, totalDiscount.value));
const hasDeposit = computed(() => draftTotals(drafts.value, totalDiscount.value).onceCents > 0);
const amount = computed(() => readDeposit(deposit.value));
const preview = computed(() =>
  lines.value &&
  form.value.name.trim() &&
  quoteDays(form.value.validDays) &&
  (!hasDeposit.value || amount.value !== null)
    ? { ...quoteBody(form.value), lines: lines.value, depositPercent: amount.value ?? 0 }
    : null,
);

async function submit(): Promise<void> {
  if (!preview.value) return;
  const sale = await api.post<Sale>(`/sales/${props.sale.id}/quotes`, preview.value);
  emit('saved', sale);
}
</script>

<template>
  <FormDialog
    :title="original ? tr('Modifier le devis') : tr('Nouveau devis')"
    :hint="
      original
        ? tr('La version modifiée reçoit un nouveau numéro. Le PDF précédent reste disponible.')
        : undefined
    "
    :submit-label="original ? tr('Créer la nouvelle version') : tr('Créer le devis')"
    :disabled="!preview"
    :submit="submit"
    wide
    @close="emit('close')"
  >
    <LiveQuoteSheet
      v-model:quote="form"
      v-model:lines="drafts"
      v-model:discount="totalDiscount"
      :issuer="seller.name"
      :deposit-percent="hasDeposit ? amount : 0"
    />
    <template #aside>
      <section class="card quote-settings">
        <h2>{{ tr('Réglages du devis') }}</h2>
        <UiField :label="tr('Valable (jours)')">
          <input
            v-model="form.validDays"
            inputmode="numeric"
            maxlength="3"
            :aria-invalid="quoteDays(form.validDays) === null"
          />
        </UiField>
        <UiField v-if="hasDeposit" :label="tr('Acompte à la commande (%)')">
          <input
            v-model="deposit"
            inputmode="numeric"
            maxlength="3"
            :aria-invalid="amount === null"
          />
        </UiField>
      </section>
    </template>
  </FormDialog>
</template>

<style scoped>
.quote-settings {
  display: grid;
  gap: var(--s4);
  padding: var(--s4);
}
.quote-settings h2 {
  font-size: var(--fs-18);
}
</style>

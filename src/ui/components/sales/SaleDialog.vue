<script setup lang="ts">
/** Entering a sale: catalog products or something else, where it stands, the deposit */
import { computed, reactive, ref, watch } from 'vue';

import { tr } from '../../../shared/i18n';
import {
  isConcluded,
  lineFromProduct,
  type QuoteSeller,
  type Sale,
  type SalesPlan,
  type SaleStatus,
} from '../../../shared/sales';
import type { LeadDetail } from '../../../shared/types';
import { api, errorMessage } from '../../api';
import { quoteClientOf } from '../../../shared/quote-client';
import { isAdmin } from '../../session';
import { products } from '../../products';
import { localDay } from '../../sales';
import FormDialog from '../FormDialog.vue';
import UiField from '../UiField.vue';
import { quoteBody, quoteDays, quoteDraft, type QuoteDraft } from './quote-draft';
import LiveQuoteSheet from './LiveQuoteSheet.vue';
import SaleSettingsFields from './SaleSettingsFields.vue';
import {
  draftTotals,
  lineDraft,
  readDeposit,
  readSaleLines,
  readTotalDiscount,
} from './sale-lines';
import SaleLinesEditor from './SaleLinesEditor.vue';
import SellerDialog from './SellerDialog.vue';

const props = defineProps<{
  leadId: number;
  sale: Sale | null;
  plan?: SalesPlan | null;
  /** Sale noted away from their record: we remind who it's for */
  clientName?: string;
  startWithQuote?: boolean;
  /** Noted on the way to something else: the title and button of that step */
  title?: string;
  submitLabel?: string;
}>();
const emit = defineEmits<{ saved: [sale: Sale]; close: [] }>();

const plannedLines = () =>
  (props.plan?.productIds ?? [])
    .flatMap((id) => products.value.find((product) => product.id === id) ?? [])
    .map((product) => lineDraft(lineFromProduct(product)));

const form = reactive({
  status: (props.sale?.status ?? (props.startWithQuote ? 'proposed' : 'sold')) as SaleStatus,
  soldOn: props.sale?.soldOn ?? localDay(),
  deposit: String(props.sale?.depositPercent ?? 50),
  notes: props.sale?.notes ?? '',
  lines: props.sale ? props.sale.lines.map(lineDraft) : plannedLines(),
});

const totalDiscount = ref(readTotalDiscount(props.sale?.lines ?? []));
const lines = computed(() => readSaleLines(form.lines, totalDiscount.value));
const totals = computed(() => draftTotals(form.lines, totalDiscount.value));
const deposit = computed(() => readDeposit(form.deposit));
/** A subscription alone is paid without a deposit: the field is hidden, what it contains blocks nothing */
const hasDeposit = computed(() => totals.value.onceCents > 0);
const canQuote = computed(() => isAdmin.value && !props.sale);
const withQuote = ref(canQuote.value && !!props.startWithQuote);
const seller = ref<QuoteSeller | null>(null);
const quote = ref<QuoteDraft | null>(null);
const sellerOpen = ref(false);
const quoteError = ref('');
const loadingQuote = ref(false);

async function prepareQuote(): Promise<void> {
  if (loadingQuote.value || (seller.value && quote.value)) return;
  quoteError.value = '';
  loadingQuote.value = true;
  try {
    const [identity, lead] = await Promise.all([
      api.get<QuoteSeller>('/sales/seller'),
      api.get<LeadDetail>(`/leads/${props.leadId}`),
    ]);
    seller.value = identity;
    quote.value = quoteDraft(quoteClientOf(lead));
  } catch (error) {
    quoteError.value = errorMessage(error);
  } finally {
    loadingQuote.value = false;
  }
}
watch(
  withQuote,
  (wanted) => {
    if (wanted) void prepareQuote();
  },
  { immediate: true },
);

const quoteReady = computed(
  () => !!seller.value?.address && !!quote.value?.name.trim() && !!quoteDays(quote.value.validDays),
);

const valid = computed(
  () =>
    (!withQuote.value || quoteReady.value) &&
    !!lines.value &&
    (!hasDeposit.value || deposit.value !== null) &&
    (!isConcluded(form.status) || !!form.soldOn),
);

async function submit(): Promise<void> {
  if (!lines.value) return;
  const body = {
    status: form.status,
    soldOn: form.soldOn || null,
    depositPercent: deposit.value ?? 0,
    lines: lines.value,
    notes: form.notes.trim() || null,
  };
  const next = props.sale
    ? await api.put<Sale>(`/sales/${props.sale.id}`, body)
    : withQuote.value && quote.value
      ? await api.post<Sale>('/sales/with-quote', {
          ...body,
          leadId: props.leadId,
          quote: quoteBody(quote.value),
        })
      : await api.post<Sale>('/sales', { ...body, leadId: props.leadId });
  emit('saved', next);
}
</script>

<template>
  <SellerDialog
    v-if="sellerOpen && seller"
    :seller="seller"
    @saved="
      seller = $event;
      sellerOpen = false;
    "
    @close="sellerOpen = false"
  />
  <FormDialog
    v-else
    :title="
      title
        ? title
        : sale
          ? tr('Modifier la vente')
          : startWithQuote
            ? tr('Nouveau devis')
            : tr('Noter une vente')
    "
    :hint="clientName ? tr('Pour {name}', { name: clientName }) : undefined"
    :submit-label="
      submitLabel
        ? submitLabel
        : sale
          ? tr('Enregistrer')
          : withQuote
            ? tr('Créer le devis')
            : tr('Noter la vente')
    "
    :disabled="!valid"
    :submit="submit"
    wide
    @close="emit('close')"
  >
    <label v-if="canQuote" class="quote-choice">
      <input v-model="withQuote" type="checkbox" />
      {{ tr('Créer un devis PDF pour cette vente') }}
    </label>

    <template v-if="!withQuote">
      <SaleLinesEditor v-model="form.lines" v-model:discount="totalDiscount" />
      <SaleSettingsFields
        v-model:status="form.status"
        v-model:sold-on="form.soldOn"
        v-model:deposit="form.deposit"
        v-model:notes="form.notes"
        :once-cents="totals.onceCents"
      />
    </template>
    <p v-else-if="loadingQuote" class="muted" role="status">{{ tr('Chargement…') }}</p>
    <p v-else-if="quoteError" class="notice danger" role="alert">
      {{ quoteError }}
      <button type="button" class="link" @click="prepareQuote">{{ tr('Réessayer') }}</button>
    </p>
    <LiveQuoteSheet
      v-else-if="seller && quote"
      v-model:quote="quote"
      v-model:lines="form.lines"
      v-model:discount="totalDiscount"
      :issuer="seller.name"
      :deposit-percent="hasDeposit ? deposit : 0"
    />

    <template v-if="withQuote" #aside>
      <section class="card quote-settings">
        <h2>{{ tr('Réglages du devis') }}</h2>
        <p v-if="seller && !seller.address" class="notice">
          <button type="button" class="link" @click="sellerOpen = true">
            {{ tr('Mes coordonnées') }}
          </button>
          {{ tr('Renseigne ton adresse pour créer le devis.') }}
        </p>
        <UiField v-if="quote" :label="tr('Valable (jours)')">
          <input
            v-model="quote.validDays"
            inputmode="numeric"
            maxlength="3"
            :aria-invalid="quoteDays(quote.validDays) === null"
          />
        </UiField>
        <SaleSettingsFields
          v-model:status="form.status"
          v-model:sold-on="form.soldOn"
          v-model:deposit="form.deposit"
          v-model:notes="form.notes"
          :once-cents="totals.onceCents"
        />
      </section>
    </template>
  </FormDialog>
</template>

<style scoped>
.quote-choice {
  display: flex;
  align-items: center;
  gap: var(--s2);
  margin-bottom: var(--s3);
}
.quote-settings {
  display: grid;
  gap: var(--s4);
  padding: var(--s4);
}
.quote-settings h2 {
  font-size: var(--fs-18);
}
</style>

<script setup lang="ts">
/** A sale's dialogs: edit it, record a payment, create a quote */
import { ref } from 'vue';

import type {
  QuoteClient,
  QuoteContent,
  QuoteSeller,
  Sale,
  SaleQuote,
} from '../../../shared/sales';
import type { LeadDetail } from '../../../shared/types';
import { api, errorMessage } from '../../api';
import PaymentDialog from '../../components/sales/PaymentDialog.vue';
import QuoteDialog from '../../components/sales/QuoteDialog.vue';
import SaleDialog from '../../components/sales/SaleDialog.vue';
import SellerDialog from '../../components/sales/SellerDialog.vue';
import { toast } from '../../feedback';
import type { SaleDialogKind } from './actions';
import { quoteClientOf } from '../../../shared/quote-client';

const props = defineProps<{
  kind: SaleDialogKind;
  sale: Sale;
  /** For a quote; when absent: read from the client's record */
  client?: QuoteClient;
}>();
const emit = defineEmits<{ done: [kind: SaleDialogKind, sale: Sale]; close: [] }>();

async function readClient(): Promise<QuoteClient> {
  const { leadId, clientName } = props.sale;
  return leadId
    ? quoteClientOf(await api.get<LeadDetail>(`/leads/${leadId}`))
    : { name: clientName, address: null, email: null, siret: null };
}

const seller = ref<QuoteSeller | null>(null);
const quoteClient = ref<QuoteClient | null>(null);
const original = ref<(SaleQuote & { content: QuoteContent }) | undefined>();
async function prepareQuote(): Promise<void> {
  try {
    const [latest] = props.sale.quotes;
    const [identity, quote] = await Promise.all([
      api.get<QuoteSeller>('/sales/seller'),
      latest
        ? api.get<SaleQuote & { content: QuoteContent }>(`/sales/quotes/${latest.id}`)
        : undefined,
    ]);
    quoteClient.value = quote?.content.client ?? props.client ?? (await readClient());
    original.value = quote;
    seller.value = identity;
  } catch (error) {
    toast(errorMessage(error), 'danger');
    emit('close');
  }
}
if (props.kind === 'quote') void prepareQuote();
</script>

<template>
  <SaleDialog
    v-if="kind === 'edit'"
    :lead-id="sale.leadId ?? 0"
    :sale="sale"
    :client-name="sale.clientName"
    @saved="emit('done', kind, sale)"
    @close="emit('close')"
  />
  <PaymentDialog
    v-else-if="kind === 'payment'"
    :sale="sale"
    @saved="emit('done', kind, $event)"
    @close="emit('close')"
  />
  <template v-else-if="seller && quoteClient">
    <!-- Without an address, a quote is incomplete: ask for it once, then carry on -->
    <SellerDialog
      v-if="!seller.address"
      :seller="seller"
      @saved="seller = $event"
      @close="emit('close')"
    />
    <QuoteDialog
      v-else
      :sale="sale"
      :client="quoteClient"
      :original="original"
      :seller="seller"
      @saved="emit('done', kind, $event)"
      @close="emit('close')"
    />
  </template>
</template>

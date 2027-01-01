<script setup lang="ts">
/**
 * Create or edit a product: fixed price, price range or to be defined. Its fields to fill in client by client are
 * managed in Settings, on the page for what we sell.
 */
import { reactive } from 'vue';

import {
  BILLING_LABELS,
  BILLINGS,
  parseEuros,
  type Billing,
  type Product,
} from '../../../shared/sales';
import { tr } from '../../../shared/i18n';
import { api } from '../../api';
import { products } from '../../products';
import { eurosInput } from '../../sales';
import FormDialog from '../FormDialog.vue';
import UiField from '../UiField.vue';
import UiSegmented from '../ui/UiSegmented.vue';
import UiSelect from '../ui/UiSelect.vue';

const props = defineProps<{ product: Product | null }>();
const emit = defineEmits<{ saved: [id: number]; close: [] }>();

type PriceMode = 'fixed' | 'range' | 'open';
const PRICE_MODES: { value: PriceMode; label: string }[] = [
  { value: 'fixed', label: tr('Fixed price') },
  { value: 'range', label: tr('Between two prices') },
  { value: 'open', label: tr('To be set') },
];
const BILLING_OPTIONS = BILLINGS.map((value) => ({ value, label: BILLING_LABELS[value] }));

function initialMode(): PriceMode {
  if (!props.product) return 'fixed';
  if (props.product.priceMinCents === null) return 'open';
  return props.product.priceMaxCents === null ? 'fixed' : 'range';
}
const euros = (cents: number | null | undefined) => (cents == null ? '' : eurosInput(cents));

const form = reactive({
  name: props.product?.name ?? '',
  description: props.product?.description ?? '',
  mode: initialMode(),
  min: euros(props.product?.priceMinCents),
  max: euros(props.product?.priceMaxCents),
  billing: (props.product?.billing ?? 'once') as Billing,
});

function readPrice(text: string): number {
  const cents = parseEuros(text);
  if (cents === null) throw new Error(tr('Enter the price in euros, for example 490.'));
  return cents;
}

async function submit(): Promise<void> {
  const min = form.mode === 'open' ? null : readPrice(form.min);
  const max = form.mode === 'range' ? readPrice(form.max) : null;
  if (min !== null && max !== null && max <= min)
    throw new Error(tr('The second price must be higher than the first.'));
  const body = {
    name: form.name.trim(),
    description: form.description.trim() || null,
    priceMinCents: min,
    priceMaxCents: max,
    billing: form.billing,
    // The server replaces the whole product: without its fields, they would disappear along with their answers
    fields: products.value.find(({ id }) => id === props.product?.id)?.fields ?? [],
  };
  const result = props.product
    ? await api.put<{ products: Product[]; id: number }>(`/products/${props.product.id}`, body)
    : await api.post<{ products: Product[]; id: number }>('/products', body);
  products.value = result.products;
  emit('saved', result.id);
}
</script>

<template>
  <FormDialog
    :title="product ? tr('Edit the product') : tr('Add a product')"
    :hint="product ? tr('Sales and quotes you’ve already made don’t change.') : undefined"
    :submit-label="product ? tr('Save') : tr('Add')"
    :disabled="!form.name.trim()"
    :submit="submit"
    @close="emit('close')"
  >
    <UiField :label="tr('Name')">
      <input
        v-model="form.name"
        maxlength="200"
        autocomplete="off"
        :placeholder="tr('For example: website redesign')"
      />
    </UiField>
    <UiField :label="tr('What’s included')" :hint="tr('Copied onto the sale and the quote')">
      <textarea v-model="form.description" rows="3" maxlength="2000"></textarea>
    </UiField>
    <UiField :label="tr('Its price')" group>
      <UiSegmented v-model="form.mode" :options="PRICE_MODES" :label="tr('Its price')" />
    </UiField>
    <div class="fields">
      <UiField
        v-if="form.mode !== 'open'"
        :label="form.mode === 'range' ? tr('From (€)') : tr('Amount (€)')"
      >
        <input v-model="form.min" inputmode="decimal" autocomplete="off" placeholder="490" />
      </UiField>
      <UiField v-if="form.mode === 'range'" :label="tr('To (€)')">
        <input v-model="form.max" inputmode="decimal" autocomplete="off" placeholder="900" />
      </UiField>
      <UiField :label="tr('Payment')" group>
        <UiSelect v-model="form.billing" :options="BILLING_OPTIONS" :aria-label="tr('Payment')" />
      </UiField>
    </div>
  </FormDialog>
</template>

<style scoped>
.fields {
  grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
  gap: var(--s3);
}
</style>

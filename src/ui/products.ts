/** Product catalog, loaded once for the whole interface, archived ones included */
import { computed, ref } from 'vue';

import type { Billing, Product } from '../shared/sales';
import { api } from './api';
import { formatShortCents } from './format';
import { tr } from '../shared/i18n';

/** Server limit, per product */
export const MAX_FIELDS = 20;

export const products = ref<Product[]>([]);
export const activeProducts = computed(() => products.value.filter((product) => !product.archived));

export async function loadProducts(): Promise<void> {
  products.value = await api.get<Product[]>('/products');
}

const SUFFIX: Record<Billing, string> = {
  once: '',
  monthly: tr(' / month'),
  yearly: tr(' / year'),
};

/** “490 €”, “400 € to 900 €”, “49 € / month” or “Price to be set” */
export function productPriceText(product: Product): string {
  const { priceMinCents: min, priceMaxCents: max } = product;
  if (min === null) return tr('Price to be set');
  const price =
    max === null
      ? formatShortCents(min)
      : tr('{min} to {max}', { min: formatShortCents(min), max: formatShortCents(max) });
  return price + SUFFIX[product.billing];
}

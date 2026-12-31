/** Catalogue de produits, chargé une fois pour toute l'interface, archivés compris */
import { computed, ref } from 'vue';

import type { Billing, Product } from '../shared/sales';
import { api } from './api';
import { formatShortCents } from './format';
import { tr } from '../shared/i18n';

/** Limite du serveur, par produit */
export const MAX_FIELDS = 20;

export const products = ref<Product[]>([]);
export const activeProducts = computed(() => products.value.filter((product) => !product.archived));

export async function loadProducts(): Promise<void> {
  products.value = await api.get<Product[]>('/products');
}

const SUFFIX: Record<Billing, string> = { once: '', monthly: tr(' / mois'), yearly: tr(' / an') };

/** « 490 € », « 400 € à 900 € », « 49 € / mois » ou « Prix à définir » */
export function productPriceText(product: Product): string {
  const { priceMinCents: min, priceMaxCents: max } = product;
  if (min === null) return tr('Prix à définir');
  const price =
    max === null
      ? formatShortCents(min)
      : tr('{min} à {max}', { min: formatShortCents(min), max: formatShortCents(max) });
  return price + SUFFIX[product.billing];
}

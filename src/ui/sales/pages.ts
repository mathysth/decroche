/** Pages de Ventes, dans l'ordre où on s'en sert ; celles des modules se glissent entre elles */
import { computed } from 'vue';

import { tr } from '../../shared/i18n';
import { insertAfter } from '../../shared/layout';
import { visible } from '../layout/arrangement';
import type { SectionEntry, SectionGroup } from '../layout/layout';
import { moduleSalesPages } from '../modules/registry';

export const SALES_ROOT = '/sales';
const pages: SectionEntry[] = [
  {
    to: '/sales/deals',
    label: tr('Ventes'),
    hint: tr('Devis, encaissé, à encaisser'),
    words: tr('devis factures paiements argent'),
  },
];

const keyOf = (to: string) => to.slice(SALES_ROOT.length + 1);
export const salesItems = computed(() =>
  insertAfter(
    pages.map((page) => ({ ...page, key: keyOf(page.to) })),
    moduleSalesPages.value.map((page) => ({ ...page, key: keyOf(page.to) })),
  ),
);
export const salesPages = computed<SectionGroup[]>(() => [
  { items: visible('sales', salesItems.value) },
]);

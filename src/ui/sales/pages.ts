/** Pages de Ventes, dans l'ordre où on s'en sert ; celles des modules se glissent entre elles */
import { computed } from 'vue';

import { tr } from '../../shared/i18n';
import { insertAfter } from '../../shared/layout';
import { moduleSalesPages } from '../modules/registry';
import type { SalesPage } from '../modules/types';

export const SALES_ROOT = '/sales';
const pages: Omit<SalesPage, 'component'>[] = [
  {
    to: '/sales/deals',
    category: 'sell',
    label: tr('Ventes'),
    icon: 'euro',
    words: tr('devis factures paiements argent'),
  },
];

const keyOf = (to: string) => to.slice(SALES_ROOT.length + 1);
export const salesPages = computed(() =>
  insertAfter(
    pages.map((page) => ({ ...page, key: keyOf(page.to) })),
    moduleSalesPages.value.map((page) => ({ ...page, key: keyOf(page.to) })),
  ),
);

/** Les clients dont parle un réglage : combien ils sont, et la liste de Clients qui les montre, avec les mêmes filtres */
import type { RouteLocationRaw } from 'vue-router';

import { EMPTY_FILTERS, type ViewFilters } from '../../../shared/views';
import { countForView } from '../../lead-views';
import { leads } from '../../leads';

export const clientsWhere = (wanted: Partial<ViewFilters>): RouteLocationRaw => ({
  path: '/clients',
  query: { filter: 'all', f: JSON.stringify(wanted) },
});

export const countClients = (wanted: Partial<ViewFilters>): number =>
  countForView(leads.value, { filters: { ...EMPTY_FILTERS, ...wanted }, ai: null });

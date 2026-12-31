import type { RouteRecordRaw } from 'vue-router';

import { tr } from '../../shared/i18n';
import DealsPage from './deals/DealsPage.vue';
import { SALES_ROOT } from './pages';

export const salesRoutes: RouteRecordRaw[] = [
  {
    path: SALES_ROOT,
    // Les modules y ajoutent leurs pages (modules/routes.ts)
    name: 'sales',
    redirect: `${SALES_ROOT}/deals`,
    children: [{ path: 'deals', component: DealsPage, meta: { title: tr('Ventes') } }],
  },
];

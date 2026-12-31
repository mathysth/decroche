import type { RouteRecordRaw } from 'vue-router';

import { tr } from '../../shared/i18n';
import SectionLayout from '../layout/SectionLayout.vue';
import DealsPage from './deals/DealsPage.vue';
import { SALES_ROOT, salesPages } from './pages';

export const salesRoutes: RouteRecordRaw[] = [
  {
    path: SALES_ROOT,
    // Les modules y ajoutent leurs pages (modules/routes.ts)
    name: 'sales',
    component: SectionLayout,
    props: () => ({ title: tr('Ventes'), root: SALES_ROOT, groups: salesPages.value }),
    meta: { title: tr('Ventes'), viewKey: 'sales' },
    children: [{ path: 'deals', component: DealsPage, meta: { title: tr('Ventes') } }],
  },
];

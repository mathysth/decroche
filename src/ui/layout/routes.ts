import type { RouteRecordRaw } from 'vue-router';

import { tr } from '../../shared/i18n';
import LayoutPage from '../settings/layout/LayoutPage.vue';
import { ALL_ROOT, ARRANGE_ROOT } from './menu';
import AllPage from './spaces/AllPage.vue';

/** Tout ce qui est allumé, et de quoi ranger le menu */
export const menuRoutes: RouteRecordRaw[] = [
  { path: ALL_ROOT, component: AllPage, meta: { title: tr('Tous les modules') } },
  {
    path: ARRANGE_ROOT,
    component: LayoutPage,
    props: { menuOnly: true },
    meta: { title: tr('Ranger le menu') },
  },
];

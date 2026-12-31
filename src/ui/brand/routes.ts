import type { RouteRecordRaw } from 'vue-router';

import { tr } from '../../shared/i18n';

/** La charte de la marque, chargée seulement quand on l'ouvre : ses images et ses sons sont lourds */
export const brandRoutes: RouteRecordRaw[] = [
  {
    path: '/brand',
    component: () => import('./guide/BrandGuide.vue'),
    // bare : sans la navigation, la charte prend tout l'écran
    meta: { title: tr('La charte'), bare: true },
  },
];

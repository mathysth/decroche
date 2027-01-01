import type { RouteRecordRaw } from 'vue-router';

import { tr } from '../../shared/i18n';

/** The brand style guide, loaded only when opened: its images and sounds are heavy */
export const brandRoutes: RouteRecordRaw[] = [
  {
    path: '/brand',
    component: () => import('./guide/BrandGuide.vue'),
    // bare: without navigation, the style guide takes the whole screen
    meta: { title: tr('Brand guide'), bare: true },
  },
];

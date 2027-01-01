import type { RouteRecordRaw } from 'vue-router';

import { tr } from '../../shared/i18n';
import AgendaPage from './AgendaPage.vue';

export const agendaRoutes: RouteRecordRaw[] = [
  { path: '/agenda', component: AgendaPage, meta: { title: tr('Calendar') } },
];

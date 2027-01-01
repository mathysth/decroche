import type { RouteRecordRaw } from 'vue-router';

import { tr } from '../../shared/i18n';
import ClientsView from './ClientsView.vue';
import ImportPage from './import/ImportPage.vue';

/**
 * A single page mounted from one client to the next (viewKey): the list keeps its search and scroll. /clients: the
 * list; /clients/12: their business; /clients/12/discussion: their exchanges; /clients/12/record, /sales: what is
 * filled in separately. Modules have their own pages in the same place (/clients/12/page).
 */
export const clientsRoutes: RouteRecordRaw[] = [
  {
    path: '/clients/import',
    component: ImportPage,
    meta: { title: tr('Importer un fichier') },
  },
  {
    path: '/clients/:id(\\d+)?/:page([a-z][a-z0-9-]*)?',
    component: ClientsView,
    meta: { title: tr('Clients'), viewKey: 'clients' },
  },
];

import type { RouteRecordRaw } from 'vue-router';

import { tr } from '../../shared/i18n';
import ClientsView from './ClientsView.vue';
import ImportPage from './import/ImportPage.vue';

/**
 * Une seule page montée d'un client à l'autre (viewKey) : la liste garde sa recherche et son défilement.
 * /clients : la liste ; /clients/12 : son établissement ; /clients/12/discussion : ses échanges ; /clients/12/record, /sales : ce qui se remplit à part.
 * Les modules ont leurs propres pages au même endroit (/clients/12/page).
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

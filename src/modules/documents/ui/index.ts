import { defineUiModule, tr } from '../../../sdk/ui';
import ClientDocuments from './ClientDocuments.vue';
import DocumentsPage from './DocumentsPage.vue';

export default defineUiModule({
  id: 'documents',
  navPages: [
    {
      to: '/documents',
      label: tr('Documents'),
      icon: 'folder',
      after: 'sales',
      words: tr('fichiers flyers propositions pdf excel'),
    },
  ],
  routes: [
    {
      // La racine, ou le dossier d'un client ; la même page montée : on y entre et on en sort sans attendre
      path: '/documents/:client(\\d+)?',
      component: DocumentsPage,
      meta: { title: tr('Documents'), viewKey: 'documents' },
    },
  ],
  leadPages: [
    {
      path: 'documents',
      label: tr('Documents'),
      menuLabel: tr('Ses documents'),
      icon: 'paperclip',
      after: 'notes',
      component: ClientDocuments,
    },
  ],
});

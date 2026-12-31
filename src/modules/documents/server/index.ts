/** Module Documents : les fichiers de l'équipe, et ceux rangés sur la page d'un client */
import { defineServerModule } from '../../../sdk/server.js';
import { manifest } from '../shared/manifest.js';
import { leadRoutes, routes } from './routes.js';
import { deleteDocumentsOf, migrations } from './store.js';

export default defineServerModule({
  manifest,
  migrations,
  leadRoutes,
  routes,
  lead: { beforeDelete: deleteDocumentsOf },
  ai: {
    tables: [
      {
        name: 'documents',
        about: 'documents(client_id, name, added_at) : fichiers rangés chez un client.',
        sql: 'SELECT lead_id AS client_id, name, added_at FROM app.documents_files WHERE $MINE(lead_id)',
      },
    ],
  },
});

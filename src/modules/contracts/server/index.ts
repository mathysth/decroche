/** Module Contrats. Ses tables viennent des migrations du noyau, d'avant qu'il soit un module. */
import { defineServerModule } from '../../../sdk/server.js';
import { manifest } from '../shared/manifest.js';
import { routes } from './routes.js';
import { auditedContract, contractSchedule, contractSummary } from './store.js';

export default defineServerModule({
  manifest,
  routes,
  sale: { detail: contractSummary, schedule: contractSchedule, audited: auditedContract },
  ai: {
    tables: [
      {
        name: 'contracts',
        about: 'contracts(sale_id, finalized_at, accepted_on) : contrats de prestation.',
        sql: 'SELECT sale_id, finalized_at, accepted_on FROM app.sale_contracts',
        adminOnly: true,
      },
    ],
  },
});

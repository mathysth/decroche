/** Module Dépenses : une page dans Ventes, réservée aux administrateurs. Sa table vient des migrations du noyau. */
import { defineServerModule } from '../../../sdk/server.js';
import { manifest } from '../shared/manifest.js';
import { routes } from './routes.js';

export default defineServerModule({
  manifest,
  routes,
  ai: {
    tables: [
      {
        name: 'expenses',
        about:
          'expenses(id, name, amount_cents, frequency, starts_on, ends_on, included) : dépenses de l’entreprise. frequency : monthly, yearly, once. included = 0 : laissée hors du total.',
        sql: 'SELECT id, name, amount_cents, frequency, starts_on, ends_on, included FROM app.business_expenses',
        adminOnly: true,
      },
    ],
  },
});

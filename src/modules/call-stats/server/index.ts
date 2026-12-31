/** Module Appels passés : une page dans Ventes. Il lit le journal des appels du noyau et n'écrit rien. */
import { defineServerModule } from '../../../sdk/server.js';
import { manifest } from '../shared/manifest.js';
import { routes } from './routes.js';

export default defineServerModule({ manifest, routes });

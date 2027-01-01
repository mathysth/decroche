/**
 * Assistant module: answers from the application's data and prepares actions. It reads other modules' data through
 * their `ai.tables` entry point. Its tables come from the core migrations, from before it was a module.
 */
import { defineServerModule } from '../../../sdk/server.js';
import { manifest } from '../shared/manifest.js';
import { routes } from './routes.js';

export default defineServerModule({ manifest, routes });

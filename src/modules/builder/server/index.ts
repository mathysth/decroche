/**
 * Créateur de modules : du vrai code, écrit par l'IA ou à la main dans l'application. Un module en ligne entre dans le registre
 * comme ceux de src/modules (engine.ts). Il n'a pas accès au serveur : son interface tourne dans une page isolée, son
 * `server.js` dans un bac à sable (runtime.ts), et tout passe par le core (methods.ts).
 */
import {
  claudeConfigured,
  currentUser,
  defineServerModule,
  watchActivity,
} from '../../../sdk/server.js';
import type { BuilderStatus } from '../shared/app.js';
import { manifest } from '../shared/manifest.js';
import {
  broadcast,
  cardTexts,
  isWorking,
  journals,
  liveApps,
  refreshApps,
  startClock,
} from './engine.js';
import { migrations } from './migrations.js';
import { routes } from './routes.js';
import { shippedIds, syncShipped } from './shipped.js';
import { tables } from './tables.js';

export default defineServerModule({
  manifest,
  migrations,
  routes,
  onAny: broadcast,
  resume: () => {
    syncShipped();
    refreshApps();
  },
  start: () => {
    startClock();
    watchActivity('travail d’un module', isWorking);
  },
  ai: {
    get tables() {
      return tables();
    },
  },
  status: (): BuilderStatus => ({
    apps: liveApps(),
    texts: cardTexts(),
    journals: journals(),
    shipped: [...shippedIds()],
    ai: claudeConfigured() && currentUser()?.role === 'admin',
  }),
});

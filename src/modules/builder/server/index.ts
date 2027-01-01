/**
 * Module builder: real code, written by the AI or by hand in the application. A live module joins the registry like
 * those in src/modules (engine.ts). It has no access to the server: its UI runs in an isolated page, its `server.js` in
 * a sandbox (runtime.ts), and everything goes through the core (methods.ts).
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
  stepsBeforeDrizzle: 10,
  routes,
  onAny: broadcast,
  resume: () => {
    syncShipped();
    refreshApps();
  },
  start: () => {
    startClock();
    watchActivity('module job', isWorking);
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

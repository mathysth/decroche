/** Modules sur mesure : ceux qu'un administrateur crée dans l'interface, sans code. Tous vivent dans ce module-ci. */
import { currentUser, defineServerModule } from '../../../sdk/server.js';

import type { CustomStatus } from '../shared/definition.js';
import { activeFields } from '../shared/definition.js';
import { manifest } from '../shared/manifest.js';
import { table } from './assistant.js';
import { usableModules } from './definitions.js';
import { canDraft } from './draft.js';
import { purgeDeleted } from './entries.js';
import { migrations } from './migrations.js';
import { leadRoutes, routes } from './routes.js';

export default defineServerModule({
  manifest,
  migrations,
  routes,
  leadRoutes,
  ai: { tables: [table] },
  start: () => purgeDeleted(),
  status: (): CustomStatus => ({
    modules: usableModules().map((module) => ({ ...module, fields: activeFields(module) })),
    ai: currentUser()?.role === 'admin' && canDraft(),
  }),
});

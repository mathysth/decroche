/** Module Boîte de réception : lit la boîte de la personne connectée, sans copier ses messages */
import { defineServerModule, ownMailboxes } from '../../../sdk/server.js';
import type { InboxStatus } from '../shared/inbox.js';
import { manifest } from '../shared/manifest.js';
import { migrations } from './images.js';
import { routes } from './routes.js';

export default defineServerModule({
  manifest,
  migrations,
  routes,
  status: (): InboxStatus => ({ hasMailbox: ownMailboxes().length > 0 }),
});

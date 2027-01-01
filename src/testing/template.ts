/** Run by global-setup.ts: an empty database with every module's tables, in DATA_DIR */
import { closeDatabase, db } from '../server/db/index.js';
import { loadModules } from '../server/modules/load.js';

await loadModules();
db();
closeDatabase();

import { config, isExposed } from './config.js';
import { createApp } from './app.js';
import { closeDatabase, db, dbPath } from './db/index.js';
import { startAutomaticBackups } from './services/backup/index.js';
import { resumeInterruptedWork } from './services/backup/resume.js';
import { startModules } from './modules/events.js';
import { loadModules } from './modules/load.js';
import { startTrash } from './services/leads/trash.js';
import { startOutbox } from './services/outbox/index.js';
import { bootstrapAccounts } from './services/accounts/index.js';
import { apiKey } from './services/secrets/index.js';

const log = (message: string) => console.log(`[decroche] ${message}`);

// Before opening the database: modules' tables are created with the others
await loadModules(log);
db();
log(`Base : ${dbPath()}`);

// Never online without accounts. With no account at all, the first admin comes from the secrets; exposed with no
// account and no secret, the server refuses to start.
const accounts = await bootstrapAccounts(config, log);
if (!accounts.ok) {
  console.error(`[decroche] ${accounts.message}`);
  process.exit(1);
}
if (isExposed(config) && !config.secureCookies)
  log('Cookie de session sans Secure : mets TRUST_PROXY=true derrière un proxy HTTPS.');
startAutomaticBackups(log);
resumeInterruptedWork(log);
// Sending approved emails and reading the sending mailboxes
startOutbox(log);
startModules(log);
// After the modules: they erase elsewhere what they keep about a client
startTrash(log);

if (!apiKey('ANTHROPIC_API_KEY'))
  log('Aucune clé Claude : ajoute la tienne dans Réglages → Modèles et budget.');

// Express also calls this function when the port is already taken
const server = createApp().listen(config.port, config.host, (error?: Error) => {
  if (error) {
    console.error(`[decroche] Impossible d’écouter sur le port ${config.port} : ${error.message}`);
    process.exit(1);
  }
  log(
    `Décroche : http://${config.host === '127.0.0.1' ? 'localhost' : config.host}:${config.port}`,
  );
});

/** Requests and sends in progress: time to finish, but less than the 10 s Docker allows */
const SHUTDOWN_MS = 5_000;

function stop(signal: string): void {
  log(`Arrêt demandé (${signal})`);
  const finish = () => {
    try {
      closeDatabase();
    } finally {
      // Right away: a background task would reopen the database
      process.exit(0);
    }
  };
  setTimeout(finish, SHUTDOWN_MS).unref();
  server.close(finish);
  server.closeIdleConnections();
}
// Only once: a second signal stops right away
process.once('SIGTERM', stop);
process.once('SIGINT', stop);

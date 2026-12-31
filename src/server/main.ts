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

const log = (message: string) => console.log(`[decroche] ${message}`);

// Avant d'ouvrir la base : les tables des modules se créent avec les autres
await loadModules(log);
db();
log(`Base : ${dbPath()}`);

// Jamais en ligne sans compte. Sans aucun compte, le premier admin vient des secrets ; exposé sans compte
// ni secret, le serveur refuse de démarrer.
const accounts = await bootstrapAccounts(config, log);
if (!accounts.ok) {
  console.error(`[decroche] ${accounts.message}`);
  process.exit(1);
}
if (isExposed(config) && !config.secureCookies)
  log('Cookie de session sans Secure : mets TRUST_PROXY=true derrière un proxy HTTPS.');
startAutomaticBackups(log);
resumeInterruptedWork(log);
// Envoi des e-mails validés et lecture des boîtes d'envoi
startOutbox(log);
startModules(log);
// Après les modules : ils effacent ailleurs ce qu'ils gardent d'un client
startTrash(log);

if (!config.anthropicApiKey)
  log(
    'ANTHROPIC_API_KEY absente : l’extraction et la rédaction utiliseront les autres identifiants Claude, s’il y en a.',
  );

// Express appelle aussi cette fonction quand le port est déjà pris
const server = createApp().listen(config.port, config.host, (error?: Error) => {
  if (error) {
    console.error(`[decroche] Impossible d’écouter sur le port ${config.port} : ${error.message}`);
    process.exit(1);
  }
  log(
    `Outil de prospection : http://${config.host === '127.0.0.1' ? 'localhost' : config.host}:${config.port}`,
  );
});

/** Requêtes et envois en cours : le temps de finir, mais moins que les 10 s laissées par Docker */
const SHUTDOWN_MS = 5_000;

function stop(signal: string): void {
  log(`Arrêt demandé (${signal})`);
  const finish = () => {
    try {
      closeDatabase();
    } finally {
      // Tout de suite : une tâche de fond rouvrirait la base
      process.exit(0);
    }
  };
  setTimeout(finish, SHUTDOWN_MS).unref();
  server.close(finish);
  server.closeIdleConnections();
}
// Une seule fois : un deuxième signal arrête tout de suite
process.once('SIGTERM', stop);
process.once('SIGINT', stop);

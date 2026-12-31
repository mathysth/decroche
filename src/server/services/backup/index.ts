/**
 * Sauvegardes de la base : copie cohérente avec VACUUM INTO, automatique une fois par jour dans DATA_DIR/backups
 * (14 gardées de chaque sorte), téléchargement et restauration depuis l'interface.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { join } from 'node:path';

import type { BackupFile } from '../../../shared/types.js';
import { config } from '../../config.js';
import { closeDatabase, db, dbPath, isDecrocheDatabase, openDatabase } from '../../db/index.js';
import { AUTO_LABEL, BACKUP_PREFIX, backupsToPrune, hasAutomaticBackup } from './prune.js';

export { KEEP_BACKUPS } from './prune.js';

const HOUR_MS = 60 * 60 * 1000;

export function backupsDir(): string {
  return join(config.dataDir, 'backups');
}

function stamp(date = new Date()): string {
  return date.toISOString().replace(/[:.]/g, '-');
}

/** Copie cohérente de la base ouverte dans `target` (qui ne doit pas exister) */
export function snapshotTo(target: string): void {
  if (existsSync(target)) rmSync(target);
  db().exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
}

export function createBackup(label: string): string {
  mkdirSync(backupsDir(), { recursive: true });
  const name = `${BACKUP_PREFIX}${stamp()}-${label}.sqlite`;
  snapshotTo(join(backupsDir(), name));
  for (const old of backupsToPrune(readdirSync(backupsDir())))
    rmSync(join(backupsDir(), old), { force: true });
  return name;
}

export function listBackups(): BackupFile[] {
  if (!existsSync(backupsDir())) return [];
  return readdirSync(backupsDir())
    .filter((name) => name.startsWith(BACKUP_PREFIX) && name.endsWith('.sqlite'))
    .sort()
    .reverse()
    .map((name) => {
      const stats = statSync(join(backupsDir(), name));
      return { name, size: stats.size, createdAt: stats.mtime.toISOString() };
    });
}

/** Chemin d'une sauvegarde existante (nom vérifié : pas de « ../ ») */
export function backupPath(name: string): string | null {
  if (!/^decroche-[\w-]+\.sqlite$/.test(name)) return null;
  const path = join(backupsDir(), name);
  return existsSync(path) ? path : null;
}

export class InvalidBackupError extends Error {
  constructor() {
    super("Ce fichier n'est pas une base de l'outil de prospection (ou il est abîmé).");
    this.name = 'InvalidBackupError';
  }
}

function removeDatabaseFiles(path: string): void {
  for (const suffix of ['', '-wal', '-shm']) rmSync(`${path}${suffix}`, { force: true });
}

/** Met `source` (même dossier, fermée) à la place de la base et l'ouvre */
function swapDatabase(source: string): void {
  closeDatabase();
  const target = dbPath();
  for (const suffix of ['-wal', '-shm']) rmSync(`${target}${suffix}`, { force: true });
  renameSync(source, target);
  db();
}

const incomingPath = () => `${dbPath()}.incoming`;

/** Copie de `uploaded` à côté de la base, migrée et sans aucune session ouverte : prête à prendre sa place */
function prepareIncoming(uploaded: string): string {
  const incoming = incomingPath();
  removeDatabaseFiles(incoming);
  copyFileSync(uploaded, incoming);
  try {
    const database = openDatabase(incoming);
    try {
      // Un ancien cookie rouvrirait sinon une session fermée depuis, ou celle d'un compte supprimé
      database.exec('DELETE FROM sessions; PRAGMA wal_checkpoint(TRUNCATE);');
    } finally {
      database.close();
    }
  } catch (error) {
    console.error('[decroche] Restauration refusée', error);
    throw new InvalidBackupError();
  }
  return incoming;
}

/** Remet la sauvegarde `name` telle quelle, sessions comprises : la restauration n'a pas eu lieu */
export function putBack(name: string): void {
  const incoming = incomingPath();
  removeDatabaseFiles(incoming);
  copyFileSync(join(backupsDir(), name), incoming);
  swapDatabase(incoming);
}

/**
 * Remplace la base par le fichier `uploaded`, en sauvegardant d'abord la base actuelle ; renvoie le nom de cette
 * sauvegarde. Tout ce qui peut échouer (fichier abîmé, migration) se joue sur une copie, avant de toucher à la base ; si
 * la nouvelle ne s'ouvre quand même pas, l'ancienne revient.
 */
export function restoreFrom(uploaded: string): string {
  if (!isDecrocheDatabase(uploaded)) throw new InvalidBackupError();
  try {
    const incoming = prepareIncoming(uploaded);
    const safety = createBackup('avant-restauration');
    try {
      swapDatabase(incoming);
    } catch (error) {
      putBack(safety);
      throw error;
    }
    return safety;
  } finally {
    removeDatabaseFiles(incomingPath());
  }
}

/** Au plus une par jour : des redémarrages répétés chasseraient les anciennes */
export function backUpOncePerDay(now = new Date()): string | null {
  const names = existsSync(backupsDir()) ? readdirSync(backupsDir()) : [];
  return hasAutomaticBackup(names, now) ? null : createBackup(AUTO_LABEL);
}

export function startAutomaticBackups(log: (message: string) => void): void {
  const run = () => {
    try {
      const name = backUpOncePerDay();
      if (name) log(`Sauvegarde automatique : ${name}`);
    } catch (error) {
      log(
        `Sauvegarde automatique impossible : ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };
  run();
  // Chaque heure : la date change pendant que le serveur tourne, et un échec est retenté
  setInterval(run, HOUR_MS).unref();
}

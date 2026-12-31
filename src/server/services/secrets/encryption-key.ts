/**
 * Clé qui chiffre ce qu'on garde de secret dans la base (clés d'API, mots de passe des boîtes). Donnée par
 * ENCRYPTION_KEY (ou MAILBOX_ENCRYPTION_KEY, l'ancien nom) ; sinon créée une fois à côté de la base, dans un fichier que
 * seul le serveur lit. Elle n'est dans aucune sauvegarde : une base copiée seule ne livre rien.
 */
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const KEY_FILE = 'encryption.key';

export function storedEncryptionKey(dataDir: string): string {
  const path = join(dataDir, KEY_FILE);
  try {
    return readFileSync(path, 'utf8').trim();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  mkdirSync(dataDir, { recursive: true });
  try {
    // wx : si un autre processus vient de la créer, la sienne reste
    writeFileSync(path, `${randomBytes(32).toString('hex')}\n`, { mode: 0o600, flag: 'wx' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
  return readFileSync(path, 'utf8').trim();
}

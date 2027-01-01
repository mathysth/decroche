/**
 * Key that encrypts the secrets we keep in the database (API keys, mailbox passwords). Given by ENCRYPTION_KEY (or
 * MAILBOX_ENCRYPTION_KEY, the old name); otherwise created once next to the database, in a file only the server reads.
 * It is in no backup: a database copied on its own reveals nothing.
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
    // wx: if another process has just created it, theirs stays
    writeFileSync(path, `${randomBytes(32).toString('hex')}\n`, { mode: 0o600, flag: 'wx' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
  return readFileSync(path, 'utf8').trim();
}

/**
 * Encryption of the sending mailboxes' app passwords: AES-256-GCM, 32-byte key given in hexadecimal by
 * MAILBOX_ENCRYPTION_KEY. Stored format: `v1:<iv base64>:<tag base64>:<encrypted base64>`. Pure functions, tested in
 * crypto.spec.ts.
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const VERSION = 'v1';

export class EncryptionKeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EncryptionKeyError';
  }
}

/** 32-byte key read from 64 hexadecimal characters; otherwise an error in French */
export function parseEncryptionKey(hex: string | undefined): Buffer {
  if (!hex)
    throw new EncryptionKeyError(
      'MAILBOX_ENCRYPTION_KEY is missing: generate it with `openssl rand -hex 32` and add it to the server’s environment.',
    );
  if (!/^[0-9a-fA-F]{64}$/.test(hex))
    throw new EncryptionKeyError(
      'MAILBOX_ENCRYPTION_KEY is invalid: 64 hexadecimal characters expected (`openssl rand -hex 32`).',
    );
  return Buffer.from(hex, 'hex');
}

/** True if the key is present and well formed */
export function encryptionKeyReady(hex: string | undefined): boolean {
  try {
    parseEncryptionKey(hex);
    return true;
  } catch {
    return false;
  }
}

export function encryptSecret(plain: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    VERSION,
    iv.toString('base64'),
    tag.toString('base64'),
    encrypted.toString('base64'),
  ].join(':');
}

export function decryptSecret(stored: string, key: Buffer): string {
  const [version, iv, tag, data] = stored.split(':');
  if (version !== VERSION || !iv || !tag || data === undefined)
    throw new EncryptionKeyError('Saved password can’t be read: enter it again.');
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString(
      'utf8',
    );
  } catch {
    throw new EncryptionKeyError(
      'Saved password can’t be decrypted: has MAILBOX_ENCRYPTION_KEY changed? Enter the mailbox password again.',
    );
  }
}

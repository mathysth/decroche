import { describe, expect, it } from 'vitest';

import {
  decryptSecret,
  encryptionKeyReady,
  encryptSecret,
  EncryptionKeyError,
  parseEncryptionKey,
} from './crypto.js';

const KEY_HEX = 'a'.repeat(64);

describe('chiffrement des mots de passe des boîtes', () => {
  it('chiffre puis déchiffre (aller-retour), avec un IV différent à chaque fois', () => {
    const key = parseEncryptionKey(KEY_HEX);
    const first = encryptSecret('abcd efgh ijkl mnop', key);
    const second = encryptSecret('abcd efgh ijkl mnop', key);
    expect(first).not.toBe(second);
    expect(first.startsWith('v1:')).toBe(true);
    expect(first).not.toContain('abcd');
    expect(decryptSecret(first, key)).toBe('abcd efgh ijkl mnop');
  });

  it('refuse une autre clé ou un texte abîmé', () => {
    const stored = encryptSecret('secret', parseEncryptionKey(KEY_HEX));
    expect(() => decryptSecret(stored, parseEncryptionKey('b'.repeat(64)))).toThrow(
      EncryptionKeyError,
    );
    expect(() => decryptSecret('v1:abc', parseEncryptionKey(KEY_HEX))).toThrow(EncryptionKeyError);
  });

  it('vérifie la clé : 64 caractères hexadécimaux', () => {
    expect(encryptionKeyReady(KEY_HEX)).toBe(true);
    expect(encryptionKeyReady(undefined)).toBe(false);
    expect(encryptionKeyReady('abc')).toBe(false);
    expect(encryptionKeyReady('z'.repeat(64))).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';

import {
  decryptSecret,
  encryptionKeyReady,
  encryptSecret,
  EncryptionKeyError,
  parseEncryptionKey,
} from './crypto.js';

const KEY_HEX = 'a'.repeat(64);

describe('encryption of mailbox passwords', () => {
  it('encrypts then decrypts (round trip), with a different IV each time', () => {
    const key = parseEncryptionKey(KEY_HEX);
    const first = encryptSecret('abcd efgh ijkl mnop', key);
    const second = encryptSecret('abcd efgh ijkl mnop', key);
    expect(first).not.toBe(second);
    expect(first.startsWith('v1:')).toBe(true);
    expect(first).not.toContain('abcd');
    expect(decryptSecret(first, key)).toBe('abcd efgh ijkl mnop');
  });

  it('refuses another key or a damaged text', () => {
    const stored = encryptSecret('secret', parseEncryptionKey(KEY_HEX));
    expect(() => decryptSecret(stored, parseEncryptionKey('b'.repeat(64)))).toThrow(
      EncryptionKeyError,
    );
    expect(() => decryptSecret('v1:abc', parseEncryptionKey(KEY_HEX))).toThrow(EncryptionKeyError);
  });

  it('checks the key: 64 hexadecimal characters', () => {
    expect(encryptionKeyReady(KEY_HEX)).toBe(true);
    expect(encryptionKeyReady(undefined)).toBe(false);
    expect(encryptionKeyReady('abc')).toBe(false);
    expect(encryptionKeyReady('z'.repeat(64))).toBe(false);
  });
});

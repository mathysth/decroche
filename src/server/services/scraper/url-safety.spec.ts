import { describe, expect, it } from 'vitest';

import { checkUrlShape, isPrivateIp, UnsafeUrlError } from './url-safety.js';

describe('isPrivateIp', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '192.88.99.1',
  ])('refuse l’IPv4 %s', (ip) => expect(isPrivateIp(ip)).toBe(true));

  it.each([
    '::1',
    '::',
    'fe80::1',
    'fec0::1',
    'fd00::1',
    '::ffff:127.0.0.1',
    '::ffff:10.0.0.1',
    'ff02::1',
    // Une IPv4 privée cachée dans une IPv6 : 6to4, Teredo, NAT64
    '2002:7f00:1::',
    '2001:0:4136:e378::1',
    '64:ff9b::a00:1',
    '64:ff9b:1::a00:1',
  ])('refuse l’IPv6 %s', (ip) => expect(isPrivateIp(ip)).toBe(true));

  it.each(['8.8.8.8', '172.32.0.1', '93.184.216.34', '2001:4860:4860::8888', '::ffff:8.8.8.8'])(
    'accepte l’adresse publique %s',
    (ip) => expect(isPrivateIp(ip)).toBe(false),
  );

  it('refuse ce qui n’est pas une IP', () => {
    expect(isPrivateIp('pas-une-ip')).toBe(true);
  });
});

describe('checkUrlShape', () => {
  it('accepte une adresse web publique', () => {
    expect(checkUrlShape('https://studio.fr/tarifs').hostname).toBe('studio.fr');
    expect(checkUrlShape('http://93.184.216.34/').hostname).toBe('93.184.216.34');
  });

  it.each([
    'ftp://studio.fr',
    'file:///etc/passwd',
    'http://localhost/',
    'http://localhost./',
    'http://2130706433/',
    'http://0x7f000001/',
    'http://169.254.169.254/latest/meta-data',
    'http://studio.fr:3000/',
    'http://192.168.0.1/',
    'http://[::1]/',
    'http://user:pw@studio.fr/',
    'https://intranet/',
    'http://printer.local/',
    'pas une url',
  ])('refuse %s', (url) => {
    expect(() => checkUrlShape(url)).toThrow(UnsafeUrlError);
  });
});

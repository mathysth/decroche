import { describe, expect, it } from 'vitest';

import { checkEmail, websiteStatusFromHttp, type MxResolver } from './checks.js';

const dnsError = (code: string) => Object.assign(new Error(code), { code });

describe('checkEmail', () => {
  it('valid when the domain has a mail server (the one with the highest priority)', async () => {
    const resolver: MxResolver = async () => [
      { exchange: 'mx2.a.fr', priority: 20 },
      { exchange: 'mx1.a.fr', priority: 10 },
    ];
    expect(await checkEmail('Contact@A.fr', resolver)).toEqual({
      status: 'valid',
      value: 'contact@a.fr',
      domain: 'a.fr',
      mx: 'mx1.a.fr',
      detail: null,
    });
  });

  it('no_mx when the domain has no MX, or a null MX', async () => {
    expect(
      (await checkEmail('a@a.fr', async () => Promise.reject(dnsError('ENODATA')))).status,
    ).toBe('no_mx');
    expect(
      (await checkEmail('a@a.fr', async () => Promise.reject(dnsError('ENOTFOUND')))).detail,
    ).toBe('domain doesn’t exist');
    expect((await checkEmail('a@a.fr', async () => [{ exchange: '', priority: 0 }])).status).toBe(
      'no_mx',
    );
  });

  it('unknown (never valid) when the DNS does not answer in time', async () => {
    const slow: MxResolver = () =>
      new Promise((resolve) => setTimeout(() => resolve([{ exchange: 'mx', priority: 1 }]), 200));
    expect((await checkEmail('a@a.fr', slow, 20)).status).toBe('unknown');
    expect(
      (await checkEmail('a@a.fr', async () => Promise.reject(dnsError('ECONNREFUSED')))).status,
    ).toBe('unknown');
  });

  it('invalid without querying the DNS for a malformed or example address', async () => {
    const never: MxResolver = () => {
      throw new Error('must not be called');
    };
    expect((await checkEmail('contact@studio', never)).status).toBe('invalid');
    expect((await checkEmail('jean@example.com', never)).status).toBe('invalid');
  });

  it('none without an address', async () => {
    expect((await checkEmail(null)).status).toBe('none');
  });
});

describe('websiteStatusFromHttp', () => {
  it('reachable on 2xx and 3xx, or behind bot protection', () => {
    expect(websiteStatusFromHttp(200)).toEqual({ ok: true, detail: null });
    expect(websiteStatusFromHttp(403).ok).toBe(true);
    expect(websiteStatusFromHttp(429).ok).toBe(true);
  });

  it('unreachable on 404, 410 and 5xx', () => {
    expect(websiteStatusFromHttp(404)).toEqual({ ok: false, detail: 'HTTP 404' });
    expect(websiteStatusFromHttp(503).ok).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';

import { checkEmail, websiteStatusFromHttp, type MxResolver } from './checks.js';

const dnsError = (code: string) => Object.assign(new Error(code), { code });

describe('checkEmail', () => {
  it('valide quand le domaine a un serveur de messagerie (le plus prioritaire)', async () => {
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

  it('no_mx quand le domaine n’a pas de MX, ou un MX nul', async () => {
    expect(
      (await checkEmail('a@a.fr', async () => Promise.reject(dnsError('ENODATA')))).status,
    ).toBe('no_mx');
    expect(
      (await checkEmail('a@a.fr', async () => Promise.reject(dnsError('ENOTFOUND')))).detail,
    ).toBe('domaine inexistant');
    expect((await checkEmail('a@a.fr', async () => [{ exchange: '', priority: 0 }])).status).toBe(
      'no_mx',
    );
  });

  it('unknown (jamais valide) quand le DNS ne répond pas à temps', async () => {
    const slow: MxResolver = () =>
      new Promise((resolve) => setTimeout(() => resolve([{ exchange: 'mx', priority: 1 }]), 200));
    expect((await checkEmail('a@a.fr', slow, 20)).status).toBe('unknown');
    expect(
      (await checkEmail('a@a.fr', async () => Promise.reject(dnsError('ECONNREFUSED')))).status,
    ).toBe('unknown');
  });

  it('invalid sans interroger le DNS pour une adresse mal formée ou d’exemple', async () => {
    const never: MxResolver = () => {
      throw new Error('ne doit pas être appelé');
    };
    expect((await checkEmail('contact@studio', never)).status).toBe('invalid');
    expect((await checkEmail('jean@example.com', never)).status).toBe('invalid');
  });

  it('none sans adresse', async () => {
    expect((await checkEmail(null)).status).toBe('none');
  });
});

describe('websiteStatusFromHttp', () => {
  it('joignable en 2xx et 3xx, ou derrière une protection anti-robots', () => {
    expect(websiteStatusFromHttp(200)).toEqual({ ok: true, detail: null });
    expect(websiteStatusFromHttp(403).ok).toBe(true);
    expect(websiteStatusFromHttp(429).ok).toBe(true);
  });

  it('injoignable en 404, 410 et 5xx', () => {
    expect(websiteStatusFromHttp(404)).toEqual({ ok: false, detail: 'HTTP 404' });
    expect(websiteStatusFromHttp(503).ok).toBe(false);
  });
});

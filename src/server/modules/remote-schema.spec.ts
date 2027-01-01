import { describe, expect, it } from 'vitest';

import {
  LeadBlocksSchema,
  missingPermissions,
  RemoteManifestSchema,
  signRequest,
  SuppliedLeadsSchema,
  verifySignature,
} from './remote-schema.js';

const manifest = { id: 'visits', name: 'Visites', description: 'Compte.', version: '1.0.0' };

describe('manifeste distant', () => {
  it('grants no permission when it asks for none', () => {
    expect(RemoteManifestSchema.parse(manifest).permissions).toEqual([]);
  });

  it('refuses a reserved ID or an unknown permission', () => {
    expect(RemoteManifestSchema.safeParse({ ...manifest, id: 'admin' }).success).toBe(false);
    expect(RemoteManifestSchema.safeParse({ ...manifest, id: '../x' }).success).toBe(false);
    expect(
      RemoteManifestSchema.safeParse({ ...manifest, permissions: ['lead:delete'] }).success,
    ).toBe(false);
  });

  it('reports the permissions not yet accepted', () => {
    expect(missingPermissions({ permissions: ['lead:read', 'events'] }, ['events'])).toEqual([
      'lead:read',
    ]);
  });
});

describe('blocs distants', () => {
  const block = (items: unknown[]) => ({ blocks: [{ id: 'a', title: 'Bloc', items }] });

  it('accepts text and an http(s) link', () => {
    expect(
      LeadBlocksSchema.safeParse(
        block([
          { type: 'text', text: 'Hello' },
          { type: 'link', label: 'View', url: 'https://exemple.fr/a' },
        ]),
      ).success,
    ).toBe(true);
  });

  it('refuses a javascript: link, an unknown type and too many blocks', () => {
    expect(
      LeadBlocksSchema.safeParse(
        block([{ type: 'link', label: 'View', url: 'javascript:alert(1)' }]),
      ).success,
    ).toBe(false);
    expect(LeadBlocksSchema.safeParse(block([{ type: 'html', html: '<b>' }])).success).toBe(false);
    const [one] = block([]).blocks;
    expect(LeadBlocksSchema.safeParse({ blocks: Array(6).fill(one) }).success).toBe(false);
  });
});

describe('supplied clients', () => {
  const answers = (record: object) => SuppliedLeadsSchema.safeParse({ records: [record] }).success;

  it('accepts a name alone, or a full record with gaps', () => {
    expect(answers({ name: 'Garage Martin' })).toBe(true);
    expect(
      answers({
        name: 'Garage Martin',
        externalId: 'g-1',
        website: 'https://martin.example',
        phone: null,
        country: 'FR',
        latitude: 45.7,
        longitude: 4.8,
      }),
    ).toBe(true);
  });

  it('refuses what isn’t expected', () => {
    expect(answers({})).toBe(false);
    expect(answers({ name: 'A', evil: 1 })).toBe(false);
    expect(answers({ name: 'A', website: 'javascript:alert(1)' })).toBe(false);
    expect(answers({ name: 'A', latitude: 200 })).toBe(false);
    expect(answers({ name: 'A', email: 'not an email' })).toBe(false);
    expect(answers({ name: 'x'.repeat(201) })).toBe(false);
    const many = Array(501).fill({ name: 'A' });
    expect(SuppliedLeadsSchema.safeParse({ records: many }).success).toBe(false);
  });
});

describe('signature', () => {
  const now = Date.parse('2026-12-28T10:00:00.000Z');
  const request = { timestamp: String(now / 1000), path: '/events', body: '{"a":1}' };
  const signature = signRequest('secret', request);

  it('accepts the request exactly as it was sent', () => {
    expect(verifySignature('secret', request, signature, now)).toBe(true);
  });

  it('refuses another secret, another address, another body or a request that is too old', () => {
    expect(verifySignature('other', request, signature, now)).toBe(false);
    expect(verifySignature('secret', { ...request, path: '/lead/action' }, signature, now)).toBe(
      false,
    );
    expect(verifySignature('secret', { ...request, body: '{}' }, signature, now)).toBe(false);
    expect(verifySignature('secret', request, signature, now + 301_000)).toBe(false);
    expect(verifySignature('secret', request, 'sha256=court', now)).toBe(false);
  });
});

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
  it('ne donne aucun droit quand il n’en demande pas', () => {
    expect(RemoteManifestSchema.parse(manifest).permissions).toEqual([]);
  });

  it('refuse un identifiant réservé ou un droit inconnu', () => {
    expect(RemoteManifestSchema.safeParse({ ...manifest, id: 'admin' }).success).toBe(false);
    expect(RemoteManifestSchema.safeParse({ ...manifest, id: '../x' }).success).toBe(false);
    expect(
      RemoteManifestSchema.safeParse({ ...manifest, permissions: ['lead:delete'] }).success,
    ).toBe(false);
  });

  it('signale les droits pas encore acceptés', () => {
    expect(missingPermissions({ permissions: ['lead:read', 'events'] }, ['events'])).toEqual([
      'lead:read',
    ]);
  });
});

describe('blocs distants', () => {
  const block = (items: unknown[]) => ({ blocks: [{ id: 'a', title: 'Bloc', items }] });

  it('accepte du texte et un lien http(s)', () => {
    expect(
      LeadBlocksSchema.safeParse(
        block([
          { type: 'text', text: 'Bonjour' },
          { type: 'link', label: 'Voir', url: 'https://exemple.fr/a' },
        ]),
      ).success,
    ).toBe(true);
  });

  it('refuse un lien javascript:, un type inconnu et trop de blocs', () => {
    expect(
      LeadBlocksSchema.safeParse(
        block([{ type: 'link', label: 'Voir', url: 'javascript:alert(1)' }]),
      ).success,
    ).toBe(false);
    expect(LeadBlocksSchema.safeParse(block([{ type: 'html', html: '<b>' }])).success).toBe(false);
    const [one] = block([]).blocks;
    expect(LeadBlocksSchema.safeParse({ blocks: Array(6).fill(one) }).success).toBe(false);
  });
});

describe('clients apportés', () => {
  const answers = (record: object) => SuppliedLeadsSchema.safeParse({ records: [record] }).success;

  it('accepte un nom seul, ou une fiche complète avec des vides', () => {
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

  it('refuse ce qui n’est pas prévu', () => {
    expect(answers({})).toBe(false);
    expect(answers({ name: 'A', evil: 1 })).toBe(false);
    expect(answers({ name: 'A', website: 'javascript:alert(1)' })).toBe(false);
    expect(answers({ name: 'A', latitude: 200 })).toBe(false);
    expect(answers({ name: 'A', email: 'pas un e-mail' })).toBe(false);
    expect(answers({ name: 'x'.repeat(201) })).toBe(false);
    const many = Array(501).fill({ name: 'A' });
    expect(SuppliedLeadsSchema.safeParse({ records: many }).success).toBe(false);
  });
});

describe('signature', () => {
  const now = Date.parse('2026-12-28T10:00:00.000Z');
  const request = { timestamp: String(now / 1000), path: '/events', body: '{"a":1}' };
  const signature = signRequest('secret', request);

  it('accepte la requête telle qu’elle est partie', () => {
    expect(verifySignature('secret', request, signature, now)).toBe(true);
  });

  it('refuse un autre secret, une autre adresse, un autre corps ou une requête trop vieille', () => {
    expect(verifySignature('autre', request, signature, now)).toBe(false);
    expect(verifySignature('secret', { ...request, path: '/lead/action' }, signature, now)).toBe(
      false,
    );
    expect(verifySignature('secret', { ...request, body: '{}' }, signature, now)).toBe(false);
    expect(verifySignature('secret', request, signature, now + 301_000)).toBe(false);
    expect(verifySignature('secret', request, 'sha256=court', now)).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';

import { cleanText, readMapping, toRecord, valueAt } from './values.js';

const from = { source: 'own-1', name: 'Annuaire', kind: null, country: 'FR' };

describe('valueAt', () => {
  it('suit clés et rangs, sans jamais sortir de la réponse', () => {
    const item = { contact: { phones: ['04', '06'] } };
    expect(valueAt(item, ['contact', 'phones', '1'])).toBe('06');
    expect(valueAt(item, ['contact', 'mobile'])).toBeUndefined();
    for (const path of [['__proto__'], ['constructor', 'name'], ['contact', 'phones', 'at']])
      expect(valueAt(item, path)).toBeUndefined();
  });
});

describe('cleanText', () => {
  it('coupe, et enlève ce qui se cache', () => {
    expect(cleanText('  Garage\n\u202E du\u0000 Port ', 200)).toBe('Garage du Port');
    expect(cleanText('x'.repeat(5000), 200)).toHaveLength(200);
    expect(cleanText({ a: 1 }, 200)).toBeNull();
    expect(cleanText('   ', 200)).toBeNull();
  });
});

describe('toRecord', () => {
  const read = (raw: Parameters<typeof toRecord>[0]) => toRecord({ name: 'A', ...raw }, from)!;

  it('rien sans nom', () => {
    expect(toRecord({ website: 'https://a.fr' }, from)).toBeNull();
  });

  it('garde seulement un site en http(s)', () => {
    expect(read({ website: 'garage.fr/contact' }).website).toMatch(/^https:\/\/garage\.fr/);
    for (const website of [
      'javascript:alert(1)',
      'data:text/html,x',
      'Voir le site',
      'https://a:b@c.fr',
    ])
      expect([website, read({ website }).website]).toEqual([website, null]);
    expect(read({ url: 'file:///etc/passwd' }).url).toBeNull();
  });

  it('écarte un numéro, un SIRET, un pays ou une position qui n’en sont pas', () => {
    expect(read({ phone: 'tel:+33 4 78 00 00 00' }).phone).toBe('+33 4 78 00 00 00');
    expect(read({ phone: 'sur demande' }).phone).toBeNull();
    expect(read({ siret: '123' }).siret).toBeNull();
    expect(read({ country: 'United States' }).country).toBe('FR');
    expect(read({ latitude: 0, longitude: 0 })).toMatchObject({ latitude: null, longitude: null });
    expect(read({ latitude: 45.7 })).toMatchObject({ latitude: null, longitude: null });
    expect(read({ latitude: '45,7', longitude: '4,8' })).toMatchObject({
      latitude: 45.7,
      longitude: 4.8,
    });
  });

  it('fabrique un identifiant stable quand la source n’en donne pas', () => {
    expect(read({ city: 'Lyon' }).externalId).toBe(read({ city: 'LYON' }).externalId);
    expect(read({ city: 'Lyon' }).externalId).not.toBe(read({ city: 'Nantes' }).externalId);
    expect(read({ externalId: 42 }).externalId).toBe('42');
  });

  it('lit une fiche par ses chemins', () => {
    const item = { title: 'Garage', geo: { coordinates: [4.8, 45.7] } };
    const record = toRecord(
      readMapping(item, {
        name: ['title'],
        longitude: ['geo', 'coordinates', '0'],
        latitude: ['geo', 'coordinates', '1'],
      }),
      from,
    );
    expect(record).toMatchObject({
      name: 'Garage',
      latitude: 45.7,
      longitude: 4.8,
      source: 'own-1',
    });
  });
});

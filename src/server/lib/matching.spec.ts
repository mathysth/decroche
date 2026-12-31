import { describe, expect, it } from 'vitest';

import {
  findDuplicate,
  identifiersOf,
  matchDoNotContact,
  normalizeDncValue,
  type DncRule,
} from './matching.js';

const ids = identifiersOf({
  websites: ['https://www.studio.fr/contact', null],
  emails: ['A@Studio.fr'],
  phones: ['06 12 34 56 78'],
  sirets: ['552 081 317'],
});

describe('identifiersOf', () => {
  it('normalise tous les identifiants', () => {
    expect(ids).toEqual({
      siteKeys: ['studio.fr'],
      domains: ['studio.fr'],
      emails: ['a@studio.fr'],
      phones: ['+33612345678'],
      sirets: ['552081317'],
    });
  });
});

describe('matchDoNotContact', () => {
  it('trouve un e-mail, un téléphone ou un domaine bloqués', () => {
    const rules: DncRule[] = [
      { kind: 'email', value: 'a@studio.fr' },
      { kind: 'phone', value: '+33612345678' },
      { kind: 'domain', value: 'autre.fr' },
    ];
    expect(matchDoNotContact(ids, rules).map((rule) => rule.kind)).toEqual(['email', 'phone']);
  });

  it('un domaine bloque ses sous-domaines et les adresses e-mail du domaine', () => {
    const sub = identifiersOf({ emails: ['x@contact.studio.fr'] });
    expect(matchDoNotContact(sub, [{ kind: 'domain', value: 'studio.fr' }])).toHaveLength(1);
    expect(matchDoNotContact(sub, [{ kind: 'domain', value: 'tudio.fr' }])).toHaveLength(0);
  });

  it('un SIRET bloque son SIREN et inversement', () => {
    expect(matchDoNotContact(ids, [{ kind: 'siret', value: '55208131766522' }])).toHaveLength(1);
    const withSiret = identifiersOf({ sirets: ['55208131766522'] });
    expect(matchDoNotContact(withSiret, [{ kind: 'siret', value: '552081317' }])).toHaveLength(1);
    expect(matchDoNotContact(withSiret, [{ kind: 'siret', value: '732829320' }])).toHaveLength(0);
  });

  it('ne bloque rien sans règle correspondante', () => {
    expect(matchDoNotContact(ids, [])).toEqual([]);
  });
});

describe('normalizeDncValue', () => {
  it('normalise selon le type', () => {
    expect(normalizeDncValue('domain', 'contact@Studio.fr')).toBe('studio.fr');
    expect(normalizeDncValue('domain', '@studio.fr')).toBe('studio.fr');
    expect(normalizeDncValue('domain', 'https://www.studio.fr/page')).toBe('studio.fr');
    expect(normalizeDncValue('email', 'nope')).toBeNull();
    expect(normalizeDncValue('phone', '06 12 34 56 78')).toBe('+33612345678');
    expect(normalizeDncValue('siret', '552 081 317 66522')).toBe('55208131766522');
  });
});

describe('findDuplicate', () => {
  it('trouve un prospect connu par site, e-mail ou téléphone', () => {
    expect(
      findDuplicate(ids, [{ id: 1, siteKey: 'studio.fr', email: null, phoneKey: null }])?.reason,
    ).toBe('même site (studio.fr)');
    expect(
      findDuplicate(ids, [{ id: 2, siteKey: null, email: 'a@studio.fr', phoneKey: null }])?.lead.id,
    ).toBe(2);
    expect(
      findDuplicate(ids, [{ id: 3, siteKey: null, email: null, phoneKey: '+33612345678' }])?.lead
        .id,
    ).toBe(3);
    expect(
      findDuplicate(ids, [
        { id: 4, siteKey: 'autre.fr', email: 'b@autre.fr', phoneKey: '+33700000000' },
      ]),
    ).toBeNull();
  });
});

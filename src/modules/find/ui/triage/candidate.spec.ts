import { describe, expect, it } from 'vitest';

import '../../../../testing/trade';

import type { DiscoveryChecks, DiscoveryItem } from '../../shared/types';
import { contactText, criteriaRows, emailOf, phoneOf, placeOf } from './candidate';

const checks = (phone: string, email: string) =>
  ({
    phone: { status: phone, raw: null, e164: phone === 'valid' ? '+33472000000' : null },
    email: { status: email, value: null, domain: null, mx: null },
  }) as unknown as DiscoveryChecks;

describe('phoneOf and emailOf', () => {
  it('only returns what can be used to reach them', () => {
    const item = { phone: '04 72 00 00 00', email: 'a@alma.fr' };
    expect(phoneOf({ ...item, checks: checks('valid', 'valid') })).toBe('+33472000000');
    expect(phoneOf({ ...item, checks: checks('invalid', 'valid') })).toBeNull();
    expect(phoneOf({ ...item, checks: null })).toBe('04 72 00 00 00');
    expect(emailOf({ ...item, checks: checks('valid', 'no_mx') })).toBeNull();
    expect(emailOf({ ...item, checks: checks('valid', 'unknown') })).toBe('a@alma.fr');
  });
});

describe('placeOf', () => {
  it('says what it is and where', () => {
    expect(placeOf({ entityType: 'venue', city: 'Lyon' })).toBe('Venue in Lyon');
    expect(placeOf({ entityType: null, city: 'Lyon' })).toBe('Lyon');
    expect(placeOf({ entityType: null, city: null })).toBe('Unknown city');
  });
});

describe('criteriaRows', () => {
  it('shows what’s in the way first, then what you asked for', () => {
    const result = (criterion: string, verdict: 'yes' | 'no' | 'unclear') => ({
      criterion,
      verdict,
      evidence: ' preuve ',
      sources: ['https://alma.fr/salles', 'javascript:alert(1)'],
    });
    const rows = criteriaRows({
      mandatory: [
        result('Business is operating', 'yes'),
        result('Matches the requested area (Lyon)', 'no'),
      ],
      criteria: [result('Hosts 100 to 300 people', 'yes')],
    });
    expect(rows.map(({ label }) => label)).toEqual([
      'In the requested area',
      'Hosts 100 to 300 people',
      'In business',
    ]);
    expect(rows[1]).toMatchObject({
      evidence: 'preuve',
      links: ['https://alma.fr/salles'],
      usual: false,
    });
  });
});

describe('contactText', () => {
  it('gathers the usable contact details, one per line', () => {
    expect(
      contactText({
        name: 'Château Alma',
        phone: '04 72 00 00 00',
        email: 'a@alma.fr',
        checks: checks('valid', 'invalid'),
        website: 'https://alma.fr',
        otherWebsites: ['https://mariages.net/alma'],
        address: '1 rue du Parc, Lyon',
      } as unknown as DiscoveryItem),
    ).toBe(
      'Château Alma\n04 72 00 00 00\nhttps://alma.fr/\nhttps://mariages.net/alma\n1 rue du Parc, Lyon',
    );
  });
});

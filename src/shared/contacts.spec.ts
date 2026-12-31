import { describe, expect, it } from 'vitest';

import { contactKey, contactNameOf } from './contacts.js';

describe('contactKey', () => {
  it('reconnaît un numéro écrit autrement', () => {
    expect(contactKey('06 12 34 56 78')).toBe(contactKey('+33612345678'));
    expect(contactKey('+33 (0)6.12.34.56.78')).toBe(contactKey('0612345678'));
  });

  it('ne tient pas compte des majuscules d’une adresse', () => {
    expect(contactKey(' Anne@Lieu.fr ')).toBe('anne@lieu.fr');
  });
});

describe('contactNameOf', () => {
  const lead = { contactNames: { '612345678': 'Anne', 'justine@lieu.fr': 'Justine' } };

  it('dit à qui est un numéro ou une adresse', () => {
    expect(contactNameOf(lead, '+33612345678')).toBe('Anne');
    expect(contactNameOf(lead, 'JUSTINE@lieu.fr')).toBe('Justine');
    expect(contactNameOf(lead, '0699999999')).toBeUndefined();
    expect(contactNameOf(lead, null)).toBeUndefined();
  });
});

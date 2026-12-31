import { describe, expect, it } from 'vitest';

import type { Meeting } from '../../shared/types';
import { linkOf, placeText, readPlace } from './meetings';

const meeting = (place: string | null): Meeting => ({
  id: 1,
  at: '2027-01-06T09:00:00.000Z',
  place,
  contactName: null,
  note: null,
});

describe('readPlace', () => {
  it('garde le lien d’une invitation collée en entier', () => {
    expect(
      readPlace('Participer avec Google Meet\nhttps://meet.google.com/abc-defg-hij\nOu composez…'),
    ).toBe('https://meet.google.com/abc-defg-hij');
  });

  it('complète un lien copié sans son début', () => {
    expect(readPlace(' meet.google.com/abc-defg-hij ')).toBe(
      'https://meet.google.com/abc-defg-hij',
    );
  });

  it('laisse une adresse comme elle est', () => {
    expect(readPlace('12 rue des Lilas, Lyon')).toBe('12 rue des Lilas, Lyon');
    expect(readPlace('  ')).toBeNull();
  });
});

describe('placeText et linkOf', () => {
  it('dit où ça se passe', () => {
    expect(placeText(meeting('https://meet.google.com/abc'))).toBe('Google Meet');
    expect(placeText(meeting('https://us02web.zoom.us/j/1'))).toBe('Zoom');
    expect(placeText(meeting('Chez lui'))).toBe('Chez lui');
  });

  it('n’ouvre que des liens web', () => {
    expect(linkOf(meeting('javascript:alert(1)'))).toBeNull();
    expect(linkOf(meeting('Chez lui'))).toBeNull();
  });
});

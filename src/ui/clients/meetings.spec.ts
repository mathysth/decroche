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
  it('keeps the link from an invitation pasted whole', () => {
    expect(readPlace('Join with Google Meet\nhttps://meet.google.com/abc-defg-hij\nOr dial…')).toBe(
      'https://meet.google.com/abc-defg-hij',
    );
  });

  it('completes a link copied without its beginning', () => {
    expect(readPlace(' meet.google.com/abc-defg-hij ')).toBe(
      'https://meet.google.com/abc-defg-hij',
    );
  });

  it('leaves an address as it is', () => {
    expect(readPlace('12 rue des Lilas, Lyon')).toBe('12 rue des Lilas, Lyon');
    expect(readPlace('  ')).toBeNull();
  });
});

describe('placeText and linkOf', () => {
  it('says where it happens', () => {
    expect(placeText(meeting('https://meet.google.com/abc'))).toBe('Google Meet');
    expect(placeText(meeting('https://us02web.zoom.us/j/1'))).toBe('Zoom');
    expect(placeText(meeting('At their place'))).toBe('At their place');
  });

  it('only opens web links', () => {
    expect(linkOf(meeting('javascript:alert(1)'))).toBeNull();
    expect(linkOf(meeting('At their place'))).toBeNull();
  });
});

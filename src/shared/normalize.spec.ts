import { describe, expect, it } from 'vitest';

import {
  emailDomain,
  hostOf,
  isLuhnValid,
  normalizeEmail,
  normalizePhone,
  normalizeSiret,
  normalizeUrl,
  simplifyText,
  siteKey,
  fullSizeImageUrl,
} from './normalize.js';

describe('normalizeUrl', () => {
  it('adds https:// and removes the anchor', () => {
    expect(normalizeUrl('example.com')).toBe('https://example.com/');
    expect(normalizeUrl('http://studio.fr/tarifs#haut')).toBe('http://studio.fr/tarifs');
  });

  it('refuses what isn’t a web address', () => {
    expect(normalizeUrl('ftp://studio.fr')).toBeNull();
    expect(normalizeUrl('not a url')).toBeNull();
    expect(normalizeUrl('localhost')).toBeNull();
    expect(normalizeUrl('')).toBeNull();
    expect(normalizeUrl(null)).toBeNull();
  });
});

describe('hostOf and siteKey', () => {
  it('removes www and lowercases', () => {
    expect(hostOf('https://WWW.Studio.fr/tarifs')).toBe('studio.fr');
    expect(siteKey('studio.fr/contact')).toBe('studio.fr');
  });

  it('keeps the first path segment for shared hosts', () => {
    expect(siteKey('https://www.facebook.com/MonStudio/photos')).toBe('facebook.com/monstudio');
    expect(siteKey('instagram.com/autre.studio')).toBe('instagram.com/autre.studio');
  });
});

describe('normalizeEmail', () => {
  it('normalizes case, spaces and mailto:', () => {
    expect(normalizeEmail(' Contact@Studio.FR ')).toBe('contact@studio.fr');
    expect(normalizeEmail('mailto:a@b.fr?subject=Hello')).toBe('a@b.fr');
    expect(emailDomain('Hello@Studio.fr')).toBe('studio.fr');
  });

  it('refuses what isn’t shaped like an address', () => {
    expect(normalizeEmail('not an email')).toBeNull();
    expect(normalizeEmail('a@b')).toBeNull();
  });
});

describe('normalizePhone', () => {
  it('turns a national number into E.164 (France by default)', () => {
    expect(normalizePhone('06 12 34 56 78')).toBe('+33612345678');
    expect(normalizePhone('tel:06.12.34.56.78')).toBe('+33612345678');
  });

  it('reads the number in the prospect’s country', () => {
    expect(normalizePhone('079 123 45 67', 'CH')).toBe('+41791234567');
    expect(normalizePhone('+41 79 123 45 67')).toBe('+41791234567');
  });

  it('keeps the digits of a number it can’t read, refuses what is too short', () => {
    expect(normalizePhone('02 123 45 67', 'BE')).toBe('021234567');
    expect(normalizePhone('12')).toBeNull();
  });
});

describe('SIRET', () => {
  it('keeps 9 or 14 digits, spaces removed', () => {
    expect(normalizeSiret('552 081 317 66522')).toBe('55208131766522');
    expect(normalizeSiret('552081317')).toBe('552081317');
    expect(normalizeSiret('123')).toBeNull();
  });

  it('checks the Luhn key', () => {
    expect(isLuhnValid('55208131766522')).toBe(true);
    expect(isLuhnValid('552081317')).toBe(true);
    expect(isLuhnValid('12345678901234')).toBe(false);
  });
});

it('simplifyText removes accents and punctuation', () => {
  expect(simplifyText('Électricité  de France !')).toBe('electricite de france');
});

describe('fullSizeImageUrl', () => {
  it('replaces a blurred AVIF Wix thumbnail with the full-size photo', () => {
    expect(
      fullSizeImageUrl(
        'https://static.wixstatic.com/media/1d8c71_10461f~mv2.jpg/v1/fill/w_147,h_184,al_c,q_80,blur_2,enc_avif,quality_auto/1d8c71_10461f~mv2.jpg',
      ),
    ).toBe(
      'https://static.wixstatic.com/media/1d8c71_10461f~mv2.jpg/v1/fit/w_1920,h_1920,q_90/1d8c71_10461f~mv2.jpg',
    );
  });

  it('leaves other addresses as they are', () => {
    expect(fullSizeImageUrl('https://bleu.fr/a.jpg')).toBe('https://bleu.fr/a.jpg');
    expect(fullSizeImageUrl('not a url')).toBe('not a url');
  });
});

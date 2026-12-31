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
  it('ajoute https:// et retire l’ancre', () => {
    expect(normalizeUrl('example.com')).toBe('https://example.com/');
    expect(normalizeUrl('http://studio.fr/tarifs#haut')).toBe('http://studio.fr/tarifs');
  });

  it('refuse ce qui n’est pas une adresse web', () => {
    expect(normalizeUrl('ftp://studio.fr')).toBeNull();
    expect(normalizeUrl('pas une url')).toBeNull();
    expect(normalizeUrl('localhost')).toBeNull();
    expect(normalizeUrl('')).toBeNull();
    expect(normalizeUrl(null)).toBeNull();
  });
});

describe('hostOf et siteKey', () => {
  it('retire www et passe en minuscules', () => {
    expect(hostOf('https://WWW.Studio.fr/tarifs')).toBe('studio.fr');
    expect(siteKey('studio.fr/contact')).toBe('studio.fr');
  });

  it('garde le premier segment du chemin pour les hébergeurs partagés', () => {
    expect(siteKey('https://www.facebook.com/MonStudio/photos')).toBe('facebook.com/monstudio');
    expect(siteKey('instagram.com/autre.studio')).toBe('instagram.com/autre.studio');
  });
});

describe('normalizeEmail', () => {
  it('normalise la casse, les espaces et mailto:', () => {
    expect(normalizeEmail(' Contact@Studio.FR ')).toBe('contact@studio.fr');
    expect(normalizeEmail('mailto:a@b.fr?subject=Bonjour')).toBe('a@b.fr');
    expect(emailDomain('Hello@Studio.fr')).toBe('studio.fr');
  });

  it('refuse ce qui n’a pas la forme d’une adresse', () => {
    expect(normalizeEmail('pas un email')).toBeNull();
    expect(normalizeEmail('a@b')).toBeNull();
  });
});

describe('normalizePhone', () => {
  it('passe un numéro national en E.164 (France par défaut)', () => {
    expect(normalizePhone('06 12 34 56 78')).toBe('+33612345678');
    expect(normalizePhone('tel:06.12.34.56.78')).toBe('+33612345678');
  });

  it('lit le numéro dans le pays du prospect', () => {
    expect(normalizePhone('079 123 45 67', 'CH')).toBe('+41791234567');
    expect(normalizePhone('+41 79 123 45 67')).toBe('+41791234567');
  });

  it('garde les chiffres d’un numéro qu’il ne sait pas lire, refuse ce qui est trop court', () => {
    expect(normalizePhone('02 123 45 67', 'BE')).toBe('021234567');
    expect(normalizePhone('12')).toBeNull();
  });
});

describe('SIRET', () => {
  it('garde 9 ou 14 chiffres, espaces retirés', () => {
    expect(normalizeSiret('552 081 317 66522')).toBe('55208131766522');
    expect(normalizeSiret('552081317')).toBe('552081317');
    expect(normalizeSiret('123')).toBeNull();
  });

  it('vérifie la clé de Luhn', () => {
    expect(isLuhnValid('55208131766522')).toBe(true);
    expect(isLuhnValid('552081317')).toBe(true);
    expect(isLuhnValid('12345678901234')).toBe(false);
  });
});

it('simplifyText retire accents et ponctuation', () => {
  expect(simplifyText('Électricité  de France !')).toBe('electricite de france');
});

describe('fullSizeImageUrl', () => {
  it('remplace une vignette Wix floutée en AVIF par la photo en grand', () => {
    expect(
      fullSizeImageUrl(
        'https://static.wixstatic.com/media/1d8c71_10461f~mv2.jpg/v1/fill/w_147,h_184,al_c,q_80,blur_2,enc_avif,quality_auto/1d8c71_10461f~mv2.jpg',
      ),
    ).toBe(
      'https://static.wixstatic.com/media/1d8c71_10461f~mv2.jpg/v1/fit/w_1920,h_1920,q_90/1d8c71_10461f~mv2.jpg',
    );
  });

  it('laisse les autres adresses telles quelles', () => {
    expect(fullSizeImageUrl('https://bleu.fr/a.jpg')).toBe('https://bleu.fr/a.jpg');
    expect(fullSizeImageUrl('pas une url')).toBe('pas une url');
  });
});

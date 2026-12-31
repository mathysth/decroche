/**
 * Normalisation des identifiants d'un prospect (site, e-mail, téléphone, SIRET) pour dédoublonner et appliquer la
 * liste « ne plus contacter ». Fonctions pures, testées dans normalize.spec.ts.
 */
import { isCountryCode, toE164, type CountryCode } from './base/index.js';

/**
 * Hébergeurs partagés : le domaine seul ne désigne pas un établissement, on garde le premier segment du chemin
 * (facebook.com/monstudio).
 */
const SHARED_HOSTS = new Set([
  'facebook.com',
  'm.facebook.com',
  'fb.com',
  'instagram.com',
  'linktr.ee',
  'linkedin.com',
  'twitter.com',
  'x.com',
  'tiktok.com',
  'youtube.com',
  'sites.google.com',
  'google.com',
  'business.site',
  'bandcamp.com',
  'soundcloud.com',
]);

/** URL saisie (avec ou sans schéma) → URL http(s) normalisée, ou null si ce n'est pas une adresse web */
export function normalizeUrl(raw: string | null | undefined): string | null {
  const value = (raw ?? '').trim();
  if (!value || /\s/.test(value)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (!url.hostname.includes('.')) return null;
  url.hash = '';
  return url.toString();
}

/** Nom d'hôte sans « www. », en minuscules */
export function hostOf(raw: string | null | undefined): string | null {
  const url = normalizeUrl(raw);
  if (!url) return null;
  return new URL(url).hostname
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/\.$/, '');
}

/**
 * Clé d'un site pour dédoublonner : le domaine (sans www), suivi du premier segment du chemin pour les hébergeurs
 * partagés (facebook.com/monstudio). null si ce n'est pas une adresse web.
 */
export function siteKey(raw: string | null | undefined): string | null {
  const url = normalizeUrl(raw);
  const host = hostOf(url);
  if (!url || !host) return null;
  if (!SHARED_HOSTS.has(host)) return host;
  const segment = new URL(url).pathname.split('/').filter(Boolean)[0];
  return segment ? `${host}/${segment.toLowerCase()}` : host;
}

/** E-mail en minuscules, sans espaces ni « mailto: » ; null s'il n'a pas la forme d'une adresse */
export function normalizeEmail(raw: string | null | undefined): string | null {
  const value = (raw ?? '')
    .trim()
    .replace(/^mailto:/i, '')
    .split('?')[0]!
    .trim()
    .toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(value) ? value : null;
}

/** Domaine d'une adresse e-mail */
export function emailDomain(email: string | null | undefined): string | null {
  const normalized = normalizeEmail(email);
  return normalized ? normalized.slice(normalized.indexOf('@') + 1) : null;
}

/**
 * Retire le 0 national écrit après l'indicatif (« +33 06… », « +33 (0)6… », « 0033 0 6… ») : il ne se compose pas
 * depuis l'étranger. Seulement pour la France, la Belgique, la Suisse et le Luxembourg (l'Italie, elle, le garde).
 */
export function dropTrunkZero(raw: string): string {
  return raw.replace(/^\s*(\+|00)\s*(33|32|41|352)[\s.-]*(\(0\)|0)/, '$1$2');
}

/**
 * Téléphone comparable : E.164 quand on sait le lire (pays du prospect, France par défaut), sinon les chiffres seuls
 * (au moins 6). null si ce n'est pas un numéro.
 */
export function normalizePhone(
  raw: string | null | undefined,
  country?: string | null,
): string | null {
  const value = dropTrunkZero((raw ?? '').replace(/^tel:/i, '').trim());
  if (!value) return null;
  const code: CountryCode = isCountryCode(country) ? country : 'FR';
  const e164 = toE164(value, code);
  if (e164) return e164;
  const digits = value.replace(/\D/g, '');
  return digits.length >= 6 && digits.length <= 15 ? digits : null;
}

/** SIRET (14 chiffres) ou SIREN (9 chiffres), espaces retirés ; null sinon */
export function normalizeSiret(raw: string | null | undefined): string | null {
  const digits = (raw ?? '').replace(/[\s.-]/g, '');
  return /^\d{14}$/.test(digits) || /^\d{9}$/.test(digits) ? digits : null;
}

/** Clé de Luhn (SIREN et SIRET), sauf La Poste dont les SIRET ne la respectent pas */
export function isLuhnValid(digits: string): boolean {
  if (!/^\d+$/.test(digits)) return false;
  if (digits.startsWith('356000000')) return true;
  let sum = 0;
  for (let i = 0; i < digits.length; i += 1) {
    let n = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  return sum % 10 === 0;
}

/** Texte comparable : minuscules, sans accents ni ponctuation */
export function simplifyText(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Version en grand d'une image d'hébergeur qui sert des vignettes retaillées. Wix :
 * `static.wixstatic.com/media/<id>~mv2.jpg/v1/fill/w_147,h_184,…,blur_2,enc_avif,…/<nom>` est une vignette floutée,
 * souvent en AVIF ; on demande la photo entière, limitée à 1920 px, sans forcer de format. Autres adresses : inchangées.
 */
export function fullSizeImageUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return raw;
  }
  if (url.hostname === 'static.wixstatic.com') {
    const match = /^\/media\/([^/]+\.(?:jpe?g|png|webp|gif|avif|heic))(?:\/v1\/.*)?$/i.exec(
      url.pathname,
    );
    if (match) {
      const file = match[1]!;
      return `https://static.wixstatic.com/media/${file}/v1/fit/w_1920,h_1920,q_90/${file}`;
    }
  }
  return raw;
}

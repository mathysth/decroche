/**
 * Normalisation of a lead's identifiers (website, email, phone, SIRET) to deduplicate and apply the “do not contact”
 * list. Pure functions, tested in normalize.spec.ts.
 */
import { isCountryCode, toE164, type CountryCode } from './base/index.js';

/**
 * Shared hosts: the domain alone doesn't identify an establishment, we keep the first path segment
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

/** Entered URL (with or without scheme) → normalised http(s) URL, or null if it isn't a web address */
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

/** Host name without “www.”, in lowercase */
export function hostOf(raw: string | null | undefined): string | null {
  const url = normalizeUrl(raw);
  if (!url) return null;
  return new URL(url).hostname
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/\.$/, '');
}

/**
 * Key of a website for deduplication: the domain (without www), followed by the first path segment for shared hosts
 * (facebook.com/monstudio). null if it isn't a web address.
 */
export function siteKey(raw: string | null | undefined): string | null {
  const url = normalizeUrl(raw);
  const host = hostOf(url);
  if (!url || !host) return null;
  if (!SHARED_HOSTS.has(host)) return host;
  const segment = new URL(url).pathname.split('/').filter(Boolean)[0];
  return segment ? `${host}/${segment.toLowerCase()}` : host;
}

/** Email in lowercase, without spaces or “mailto:”; null if it doesn't have the shape of an address */
export function normalizeEmail(raw: string | null | undefined): string | null {
  const value = (raw ?? '')
    .trim()
    .replace(/^mailto:/i, '')
    .split('?')[0]!
    .trim()
    .toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(value) ? value : null;
}

/** Domain of an email address */
export function emailDomain(email: string | null | undefined): string | null {
  const normalized = normalizeEmail(email);
  return normalized ? normalized.slice(normalized.indexOf('@') + 1) : null;
}

/**
 * Removes the national 0 written after the dialling code (“+33 06…”, “+33 (0)6…”, “0033 0 6…”): it isn't dialled from
 * abroad. Only for France, Belgium, Switzerland and Luxembourg (Italy keeps it).
 */
export function dropTrunkZero(raw: string): string {
  return raw.replace(/^\s*(\+|00)\s*(33|32|41|352)[\s.-]*(\(0\)|0)/, '$1$2');
}

/**
 * Comparable phone number: E.164 when we can read it (lead's country, France by default), otherwise the digits alone
 * (at least 6). null if it isn't a number.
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

/** SIRET (14 digits) or SIREN (9 digits), spaces removed; null otherwise */
export function normalizeSiret(raw: string | null | undefined): string | null {
  const digits = (raw ?? '').replace(/[\s.-]/g, '');
  return /^\d{14}$/.test(digits) || /^\d{9}$/.test(digits) ? digits : null;
}

/** Luhn check digit (SIREN and SIRET), except La Poste, whose SIRETs don't follow it */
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

/** Comparable text: lowercase, without accents or punctuation */
export function simplifyText(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Large version of an image from a host that serves resized thumbnails. Wix:
 * `static.wixstatic.com/media/<id>~mv2.jpg/v1/fill/w_147,h_184,…,blur_2,enc_avif,…/<nom>` is a blurred thumbnail, often
 * in AVIF; we request the whole photo, limited to 1920 px, without forcing a format. Other addresses: unchanged.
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

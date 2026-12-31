/**
 * Liens construits à partir de données venues du web ou de Claude : seules les adresses http(s) sont gardées, pour
 * qu'une valeur comme « javascript:… » ne puisse jamais finir dans un href (XSS). Partagé par le serveur et l'interface,
 * testé dans safe-url.spec.ts.
 */
export function safeUrl(value: string | null | undefined): string | null {
  const raw = (value ?? '').trim();
  if (!/^https?:\/\//i.test(raw)) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Compte Instagram : « @pseudo » (pseudo valide) ou lien http(s) ; null sinon */
export function safeInstagram(value: string | null | undefined): string | null {
  const raw = (value ?? '').trim();
  const handle = raw.replace(/^@/, '');
  if (/^[A-Za-z0-9._]{1,30}$/.test(handle)) return `@${handle}`;
  return safeUrl(raw);
}

/** Lien cliquable vers un compte Instagram, ou null */
export function instagramHref(value: string | null | undefined): string | null {
  const safe = safeInstagram(value);
  if (!safe) return null;
  return safe.startsWith('@') ? `https://instagram.com/${safe.slice(1)}` : safe;
}

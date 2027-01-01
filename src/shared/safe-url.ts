/**
 * Links built from data coming from the web or from Claude: only http(s) addresses are kept, so that a value like
 * “javascript:…” can never end up in an href (XSS). Shared by the server and the interface, tested in safe-url.spec.ts.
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

/** Instagram account: “@pseudo” (valid handle) or http(s) link; null otherwise */
export function safeInstagram(value: string | null | undefined): string | null {
  const raw = (value ?? '').trim();
  const handle = raw.replace(/^@/, '');
  if (/^[A-Za-z0-9._]{1,30}$/.test(handle)) return `@${handle}`;
  return safeUrl(raw);
}

/** Clickable link to an Instagram account, or null */
export function instagramHref(value: string | null | undefined): string | null {
  const safe = safeInstagram(value);
  if (!safe) return null;
  return safe.startsWith('@') ? `https://instagram.com/${safe.slice(1)}` : safe;
}

/**
 * A client's email addresses: the main one, those from their record, and those added by hand (kept apart, since
 * rereading their website rewrites the record). The first one is the one we write to. Pure functions, tested in
 * emails.spec.ts.
 */
import { normalizeEmail } from '../../shared/normalize.js';

export const MAX_EMAILS = 10;

export interface EmailSources {
  main: string | null;
  record: readonly string[];
  others: readonly string[];
}
export type EmailChange = { add: string } | { remove: string } | { main: string };

export const parseEmails = (json: string | null | undefined): string[] =>
  json ? (JSON.parse(json) as string[]) : [];

export function allEmails({ main, record, others }: EmailSources): string[] {
  const all = [main, ...record, ...others].map((email) => normalizeEmail(email));
  return [...new Set(all.filter((email) => email !== null))];
}

/** `email`: address already normalized. Nothing changes if it is already there, or if it is not there. */
export function changeEmails(sources: EmailSources, change: EmailChange): EmailSources {
  const known = allEmails(sources);
  if ('add' in change) {
    if (known.includes(change.add)) return sources;
    return known.length
      ? { ...sources, others: [...sources.others, change.add] }
      : { ...sources, main: change.add };
  }
  if ('remove' in change) {
    const kept = (email: string) => normalizeEmail(email) !== change.remove;
    return {
      main: sources.main && kept(sources.main) ? sources.main : null,
      record: sources.record.filter(kept),
      others: sources.others.filter(kept),
    };
  }
  if (!known.includes(change.main)) return sources;
  const others = [...sources.others, ...(sources.main ? [sources.main] : [])];
  return {
    ...sources,
    main: change.main,
    others: [...new Set(others)].filter((email) => email !== change.main),
  };
}

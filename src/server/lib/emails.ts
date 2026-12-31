/**
 * Les adresses e-mail d'un client : la principale, celles de sa fiche, et celles ajoutées à la main (gardées à part, relire
 * son site réécrit la fiche). La première est celle à qui on écrit. Fonctions pures, testées dans emails.spec.ts.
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

/** `email` : adresse déjà normalisée. Rien ne change si elle est déjà là, ou si elle n'y est pas. */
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

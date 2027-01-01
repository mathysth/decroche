/**
 * A lead's email ready to send, shared by manual and automatic sending: “Do not contact” checked again, client's
 * address, and module placeholders ({{…}}) replaced with their real value.
 */
import { isEmailKind, type TextKind, type TextLanguage } from '../../../shared/types.js';
import { assertContactable } from '../../db/dnc.js';
import { getLeadRow, getTexts, leadEmails, leadIdentifiers, type LeadRow } from '../../db/leads.js';
import { emailTokens } from '../../modules/registry.js';

/** Email that cannot go out as is (missing text, resume link absent or expired…): 400 */
export class EmailNotReadyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EmailNotReadyError';
  }
}

/** Address to write to: the main one, otherwise the first valid address on the record, otherwise one added by hand */
export const emailToWrite = (row: LeadRow): string | null => leadEmails(row)[0] ?? null;

/** Those chosen for this message, all on their record; with no choice, the main address */
export function recipientsOf(row: LeadRow, chosen: string[] | undefined): string {
  if (!chosen?.length) return emailToWrite(row) ?? '';
  const known = leadEmails(row);
  if (chosen.some((address) => !known.includes(address)))
    throw new EmailNotReadyError('Cette adresse n’est plus sur sa fiche : choisis-en une autre.');
  return [...new Set(chosen)].join(', ');
}

export interface ResolvedEmail {
  /** Several addresses: comma-separated */
  to: string;
  subject: string;
  body: string;
  language: TextLanguage;
}

export async function resolvedEmail(
  id: number,
  kind: TextKind,
  /** A message pasted into a contact form doesn't need an address */
  options: { requireRecipient?: boolean; to?: string[] } = {},
): Promise<ResolvedEmail> {
  if (!isEmailKind(kind)) throw new EmailNotReadyError("Le script d'appel ne s'envoie pas.");
  const row = getLeadRow(id);
  assertContactable(leadIdentifiers(row));
  const text = getTexts(id).find((item) => item.kind === kind);
  if (!text) throw new EmailNotReadyError('Choisis ou rédige cet e-mail d’abord.');
  const to = recipientsOf(row, options.to);
  if (!to && options.requireRecipient !== false)
    throw new EmailNotReadyError('Je n’ai pas son adresse e-mail : ajoute-la à sa fiche.');
  let body = text.body;
  for (const { token, resolve } of emailTokens())
    if (body.includes(token)) body = body.split(token).join(await resolve(id));
  // The module that replaced this placeholder is turned off: the client would receive “{{…}}”
  const left = /\{\{[a-z_]+\}\}/.exec(body);
  if (left)
    throw new EmailNotReadyError(
      `Je ne sais plus remplacer ${left[0]} : retire-le de l’e-mail, ou rallume son module.`,
    );
  return { to, subject: text.subject ?? '', body, language: text.language };
}

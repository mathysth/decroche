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
    throw new EmailNotReadyError('This address is no longer on their record: choose another one.');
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
  if (!isEmailKind(kind)) throw new EmailNotReadyError('The call script can’t be sent.');
  const row = getLeadRow(id);
  assertContactable(leadIdentifiers(row));
  const text = getTexts(id).find((item) => item.kind === kind);
  if (!text) throw new EmailNotReadyError('Choose or write this email first.');
  const to = recipientsOf(row, options.to);
  if (!to && options.requireRecipient !== false)
    throw new EmailNotReadyError('I don’t have their email address: add it to their profile.');
  let body = text.body;
  for (const { token, resolve } of emailTokens())
    if (body.includes(token)) body = body.split(token).join(await resolve(id));
  // The module that replaced this placeholder is turned off: the client would receive “{{…}}”
  const left = /\{\{[a-z_]+\}\}/.exec(body);
  if (left)
    throw new EmailNotReadyError(
      `I no longer know what to put for ${left[0]}: remove it from the email, or turn its module back on.`,
    );
  return { to, subject: text.subject ?? '', body, language: text.language };
}

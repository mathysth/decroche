/**
 * E-mail prêt à envoyer d'un prospect, commun à l'envoi manuel et à l'envoi automatique : « Ne plus
 * contacter » revérifié, adresse du client, et repères des modules ({{…}}) remplacés par leur vraie
 * valeur.
 */
import { isEmailKind, type TextKind, type TextLanguage } from '../../../shared/types.js';
import { assertContactable } from '../../db/dnc.js';
import { getLeadRow, getTexts, leadEmails, leadIdentifiers, type LeadRow } from '../../db/leads.js';
import { emailTokens } from '../../modules/registry.js';

/** E-mail qui ne peut pas partir tel quel (texte manquant, lien de reprise absent ou expiré…) : 400 */
export class EmailNotReadyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EmailNotReadyError';
  }
}

/** Adresse à qui écrire : la principale, sinon la première adresse valable de la fiche, sinon une ajoutée à la main */
export const emailToWrite = (row: LeadRow): string | null => leadEmails(row)[0] ?? null;

/** Celles choisies pour ce message, toutes sur sa fiche ; sans choix, l'adresse principale */
export function recipientsOf(row: LeadRow, chosen: string[] | undefined): string {
  if (!chosen?.length) return emailToWrite(row) ?? '';
  const known = leadEmails(row);
  if (chosen.some((address) => !known.includes(address)))
    throw new EmailNotReadyError('Cette adresse n’est plus sur sa fiche : choisis-en une autre.');
  return [...new Set(chosen)].join(', ');
}

export interface ResolvedEmail {
  /** Plusieurs adresses : séparées par des virgules */
  to: string;
  subject: string;
  body: string;
  language: TextLanguage;
}

export async function resolvedEmail(
  id: number,
  kind: TextKind,
  /** Un message collé dans un formulaire de contact n'a pas besoin d'adresse */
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
  // Le module qui remplaçait ce repère est éteint : le client recevrait « {{…}} »
  const left = /\{\{[a-z_]+\}\}/.exec(body);
  if (left)
    throw new EmailNotReadyError(
      `Je ne sais plus remplacer ${left[0]} : retire-le de l’e-mail, ou rallume son module.`,
    );
  return { to, subject: text.subject ?? '', body, language: text.language };
}

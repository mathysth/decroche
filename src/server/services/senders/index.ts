import { ManualSender } from './manual.js';
import type { EmailSender } from './types.js';

/**
 * Sans boîte choisie : le message s'ouvre dans la messagerie de la personne (lien mailto). Ce que Décroche envoie lui-même,
 * à la main ou en séquence, passe par SmtpSender (services/outbox).
 */
export function emailSender(): EmailSender {
  return new ManualSender();
}

export { SmtpSender, type SmtpAccount } from './smtp.js';
export type { EmailSender, OutgoingEmail, SendResult } from './types.js';

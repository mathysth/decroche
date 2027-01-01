import { ManualSender } from './manual.js';
import type { EmailSender } from './types.js';

/**
 * With no mailbox chosen: the message opens in the person's mail client (mailto link). What Décroche sends itself, by
 * hand or in a sequence, goes through SmtpSender (services/outbox).
 */
export function emailSender(): EmailSender {
  return new ManualSender();
}

export { SmtpSender, type SmtpAccount } from './smtp.js';
export type { EmailSender, OutgoingEmail, SendResult } from './types.js';

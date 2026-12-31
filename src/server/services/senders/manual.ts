import type { EmailSender, OutgoingEmail, SendResult } from './types.js';

/** Lien mailto: avec objet et corps encodés (RFC 6068 : %20 pour les espaces, CRLF pour les retours à la ligne) */
export function mailtoUrl(email: Pick<OutgoingEmail, 'to' | 'subject' | 'body'>): string {
  const params = [
    `subject=${encodeURIComponent(email.subject)}`,
    `body=${encodeURIComponent(email.body.replace(/\r?\n/g, '\r\n'))}`,
  ];
  // Plusieurs adresses : séparées par des virgules, qui ne s'encodent pas
  const to = email.to
    .split(',')
    .map((address) => encodeURIComponent(address.trim()).replace(/%40/g, '@'))
    .join(',');
  return `mailto:${to}?${params.join('&')}`;
}

export class ManualSender implements EmailSender {
  readonly id = 'manual' as const;
  readonly automatic = false;

  async send(email: OutgoingEmail): Promise<SendResult> {
    return { mode: 'manual', mailtoUrl: mailtoUrl(email) };
  }
}

import type { EmailSender, OutgoingEmail, SendResult } from './types.js';

/** mailto: link with encoded subject and body (RFC 6068: %20 for spaces, CRLF for line breaks) */
export function mailtoUrl(email: Pick<OutgoingEmail, 'to' | 'subject' | 'body'>): string {
  const params = [
    `subject=${encodeURIComponent(email.subject)}`,
    `body=${encodeURIComponent(email.body.replace(/\r?\n/g, '\r\n'))}`,
  ];
  // Several addresses: comma-separated, and the commas are not encoded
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

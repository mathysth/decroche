/**
 * Sending over SMTP from a Hostinger or Google Workspace mailbox, with TLS: username = the mailbox's address (not an
 * alias's), the mailbox password (Hostinger) or an app password (Google). In test mode, nothing goes out.
 */
import nodemailer from 'nodemailer';

import { MAILBOX_PROVIDERS, type MailboxProvider } from '../../../shared/outbox.js';
import type { EmailSender, OutgoingEmail, SendResult } from './types.js';

export interface SmtpAccount {
  provider: MailboxProvider;
  address: string;
  /** Address that opens the mailbox; the same as `address`, except for an alias */
  login: string;
  displayName: string;
  password: string;
}

export function smtpTransport(account: SmtpAccount) {
  return nodemailer.createTransport({
    host: MAILBOX_PROVIDERS[account.provider].smtp,
    port: 465,
    secure: true,
    auth: { user: account.login, pass: account.password },
    connectionTimeout: 20_000,
    greetingTimeout: 20_000,
    socketTimeout: 60_000,
  });
}

const messageOf = (account: SmtpAccount, email: OutgoingEmail) => ({
  from: { name: account.displayName, address: account.address },
  to: email.to,
  subject: email.subject,
  text: email.body,
  // An image pasted into the signature is sent attached to the message: mail clients don't display “data:” addresses
  ...(email.html ? { html: email.html, attachDataUrls: true } : {}),
  ...(email.messageId ? { messageId: email.messageId } : {}),
  ...(email.inReplyTo ? { inReplyTo: email.inReplyTo } : {}),
  ...(email.references?.length ? { references: [...email.references] } : {}),
  headers: { ...(email.headers ?? {}) },
});

/** The message as written over the network, to file it in “Sent” */
export async function rawMessage(account: SmtpAccount, email: OutgoingEmail): Promise<Buffer> {
  const { message } = await nodemailer
    .createTransport({ streamTransport: true, buffer: true, newline: 'windows' })
    .sendMail(messageOf(account, email));
  return message as Buffer;
}

export class SmtpSender implements EmailSender {
  readonly id = 'smtp' as const;
  readonly automatic: boolean;

  constructor(
    private readonly account: SmtpAccount,
    private readonly options: { dryRun: boolean },
  ) {
    this.automatic = !options.dryRun;
  }

  async send(email: OutgoingEmail): Promise<SendResult> {
    const sentAt = new Date().toISOString();
    const messageId = email.messageId ?? '';
    if (this.options.dryRun) return { mode: 'dry_run', providerMessageId: messageId, sentAt };
    const transport = smtpTransport(this.account);
    try {
      const info = await transport.sendMail(messageOf(this.account, email));
      return { mode: 'sent', providerMessageId: info.messageId || messageId, sentAt };
    } finally {
      transport.close();
    }
  }
}

/**
 * Envoi par SMTP depuis une boîte Hostinger ou Google Workspace, en TLS : identifiant = l'adresse de
 * la boîte (pas celle d'un alias), mot de passe de la boîte (Hostinger) ou mot de passe d'application (Google). En mode essai, rien ne part.
 */
import nodemailer from 'nodemailer';

import { MAILBOX_PROVIDERS, type MailboxProvider } from '../../../shared/outbox.js';
import type { EmailSender, OutgoingEmail, SendResult } from './types.js';

export interface SmtpAccount {
  provider: MailboxProvider;
  address: string;
  /** Adresse qui ouvre la boîte ; la même que `address`, sauf pour un alias */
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
  // Une image collée dans la signature part jointe au message : les messageries n'affichent pas les adresses « data: »
  ...(email.html ? { html: email.html, attachDataUrls: true } : {}),
  ...(email.messageId ? { messageId: email.messageId } : {}),
  ...(email.inReplyTo ? { inReplyTo: email.inReplyTo } : {}),
  ...(email.references?.length ? { references: [...email.references] } : {}),
  headers: { ...(email.headers ?? {}) },
});

/** Le message tel qu'il s'écrit sur le réseau, pour le ranger dans « Messages envoyés » */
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

/**
 * Sending prospecting emails. ManualSender: the email opens in the founder's mail client and they mark it as sent by
 * hand (always available). SmtpSender: the tool sends by itself from a warmed-up Google Workspace mailbox (Inboxkit),
 * with its app password, over SMTP.
 */

export interface OutgoingEmail {
  leadId: number;
  to: string;
  subject: string;
  body: string;
  /** Automatic sending: HTML part, thread and unsubscribe headers */
  html?: string;
  messageId?: string;
  inReplyTo?: string | null;
  references?: readonly string[];
  headers?: Readonly<Record<string, string>>;
}

export type SendResult =
  /** The tool prepares the email, the founder sends it themselves then marks it as sent */
  | { mode: 'manual'; mailtoUrl: string }
  /** Sent by the tool */
  | { mode: 'sent'; providerMessageId: string; sentAt: string }
  /** Test mode: everything is ready, nothing went out */
  | { mode: 'dry_run'; providerMessageId: string; sentAt: string };

export interface EmailSender {
  readonly id: 'manual' | 'smtp';
  /** true if send() really sends the email (otherwise it has to be marked as sent by hand) */
  readonly automatic: boolean;
  send(email: OutgoingEmail): Promise<SendResult>;
}

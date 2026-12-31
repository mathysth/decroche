/**
 * Envoi des e-mails de prospection. ManualSender : l'e-mail s'ouvre dans la messagerie du fondateur et il le marque
 * envoyé à la main (toujours disponible). SmtpSender : l'outil envoie lui-même depuis une boîte Google
 * Workspace préchauffée (Inboxkit), avec son mot de passe d'application, en SMTP.
 */

export interface OutgoingEmail {
  leadId: number;
  to: string;
  subject: string;
  body: string;
  /** Envoi automatique : partie HTML, en-têtes du fil et de désinscription */
  html?: string;
  messageId?: string;
  inReplyTo?: string | null;
  references?: readonly string[];
  headers?: Readonly<Record<string, string>>;
}

export type SendResult =
  /** L'outil prépare l'e-mail, le fondateur l'envoie lui-même puis le marque envoyé */
  | { mode: 'manual'; mailtoUrl: string }
  /** Envoyé par l'outil */
  | { mode: 'sent'; providerMessageId: string; sentAt: string }
  /** Mode essai : tout est prêt, rien n'est parti */
  | { mode: 'dry_run'; providerMessageId: string; sentAt: string };

export interface EmailSender {
  readonly id: 'manual' | 'smtp';
  /** true si send() envoie vraiment l'e-mail (sinon il faut le marquer envoyé à la main) */
  readonly automatic: boolean;
  send(email: OutgoingEmail): Promise<SendResult>;
}

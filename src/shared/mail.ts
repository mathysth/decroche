/** Sa boîte e-mail, lue au moment où on la demande : rien n'est gardé dans la base (services/outbox/read-mail.ts) */
import type { EmailOpens } from './email-tracking.js';

export interface Person {
  name: string;
  address: string;
}
export type MailFolder = 'inbox' | 'sent';
/** Où est un message : sa boîte, son dossier, son numéro */
export interface MailPlace {
  boxId: number;
  folder: MailFolder;
  uid: number;
}

/** Le client à qui est une adresse */
export interface MailClient {
  /** Seulement si la personne peut l'ouvrir */
  client: { id: number; name: string } | null;
  /** C'est un client, mais suivi par quelqu'un d'autre */
  taken: boolean;
}

/** Une ligne de la liste */
export interface MailLine extends MailClient {
  uid: number;
  folder: MailFolder;
  /** Son `Message-ID`, et ceux auxquels il fait suite : ce qui range deux messages dans le même fil */
  messageId: string;
  references: string[];
  from: Person;
  to: Person[];
  subject: string;
  at: string;
  seen: boolean;
  answered: boolean;
  hasFiles: boolean;
  /** S'il a été ouvert ; null pour un message reçu, ou parti sans suivi */
  opens: EmailOpens | null;
}

export interface MailPage {
  lines: MailLine[];
  /** Messages non lus dans toute la boîte de réception ; 0 pour les envoyés */
  unread: number;
  /** Il en reste de plus anciens */
  more: boolean;
}

export interface Conversation {
  /** Le reste du même fil, du plus récent au plus ancien */
  thread: MailLine[];
  /** Les autres échanges avec cette personne, dans d'autres fils */
  others: MailLine[];
}

export interface Mail extends MailLine {
  cc: Person[];
  /** Où part la réponse */
  replyTo: Person;
  /** Tel que reçu : à montrer dans <Html>, jamais dans la page */
  html: string;
  /** La personne a déjà voulu voir les images de cet expéditeur */
  showImages: boolean;
  /** Ses dernières ouvertures, la plus récente d'abord */
  openLog: string[];
  files: { index: number; name: string; size: number }[];
}

/** Rattaché à un client : de quoi annuler */
export interface MailAttachment {
  clientId: number;
  eventId: number;
  addedEmail: string | null;
}

/** Écrit et pas parti : à valider, prévu, ou refusé */
export interface WaitingMail {
  id: number;
  state: 'failed' | 'pending' | 'scheduled';
  clientId: number;
  clientName: string;
  subject: string;
  /** Quand il part ; null : dès que possible */
  at: string | null;
  error: string | null;
}

/** Personne ne lit ces adresses : les retenir pour un client lui donnerait les messages de tous les autres */
const AUTOMATIC =
  /^(?:no|ne-?pas|do-?not|dont)[._-]?(?:reply|repondre|répondre)|^(?:notifications?|mailer-daemon|postmaster|bounces?)(?:[+._-]|@)/i;
export const isAutomatic = (address: string): boolean => AUTOMATIC.test(address);
/** L'adresse de la personne : l'expéditeur, sinon celle où répondre (un formulaire de site écrit de « no-reply ») */
export const personalAddress = ({ from, replyTo }: Pick<Mail, 'from' | 'replyTo'>): string | null =>
  [from.address, replyTo.address].find((address) => address && !isAutomatic(address)) ?? null;

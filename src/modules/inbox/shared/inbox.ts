import type { EmailOpens } from '../../../sdk/shared.js';

/** Ce que le serveur et l'écran se disent. Rien n'est gardé dans la base : tout vient de la boîte, au moment où on la lit. */
export interface Person {
  name: string;
  address: string;
}

/** Une ligne de la liste */
export interface MailLine {
  uid: number;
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
  /** Le client qui écrit, ou à qui on a écrit */
  leadId: number | null;
}

export interface MailPage {
  lines: MailLine[];
  /** Messages non lus dans toute la boîte de réception ; 0 pour les envoyés */
  unread: number;
  /** Il en reste de plus anciens */
  more: boolean;
}

/** Un message trouvé autour de celui qu'on lit, dans un dossier ou l'autre */
export interface NearbyMail extends MailLine {
  folder: 'inbox' | 'sent';
}

export interface Conversation {
  /** Le reste du même fil, du plus récent au plus ancien */
  thread: NearbyMail[];
  /** Les autres échanges avec cette personne, dans d'autres fils */
  others: NearbyMail[];
}

export interface MailFile {
  index: number;
  name: string;
  size: number;
}

export interface Mail extends MailLine {
  cc: Person[];
  /** Où part la réponse */
  replyTo: Person;
  /** Tel que reçu : l'écran le nettoie et l'isole avant de le montrer */
  html: string;
  /** On a déjà voulu voir les images de cette personne */
  showImages: boolean;
  /** Ses dernières ouvertures, la plus récente d'abord */
  openLog: string[];
  files: MailFile[];
}

/** Rattaché à un client : de quoi annuler */
export interface Attachment {
  leadId: number;
  eventId: number;
  addedEmail: string | null;
}

/** À qui est une adresse qu'on vient de taper */
export interface Recipient {
  /** Un client qu'on peut ouvrir : le message restera dans sa conversation */
  leadId: number | null;
  /** Suivi par quelqu'un d'autre */
  taken: boolean;
}

/** Personne ne lit ces adresses : les retenir pour un client lui donnerait les messages de tous les autres */
const AUTOMATIC =
  /^(?:no|ne-?pas|do-?not|dont)[._-]?(?:reply|repondre|répondre)|^(?:notifications?|mailer-daemon|postmaster|bounces?)(?:[+._-]|@)/i;
/** L'adresse de la personne : l'expéditeur, sinon celle où répondre (un formulaire de site écrit de « no-reply ») */
export const personalAddress = ({ from, replyTo }: Pick<Mail, 'from' | 'replyTo'>): string | null =>
  [from.address, replyTo.address].find((address) => address && !AUTOMATIC.test(address)) ?? null;

/** Ce que le module dit de lui à l'écran : la page n'a de sens qu'avec une boîte à soi */
export interface InboxStatus {
  hasMailbox: boolean;
}

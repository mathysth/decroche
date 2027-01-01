/**
 * Their email mailbox, read at the moment it is requested: nothing is kept in the database
 * (services/outbox/read-mail.ts)
 */
import type { EmailOpens } from './email-tracking.js';

export interface Person {
  name: string;
  address: string;
}
export type MailFolder = 'inbox' | 'sent';
/** Where a message is: its mailbox, its folder, its number */
export interface MailPlace {
  boxId: number;
  folder: MailFolder;
  uid: number;
}

/** The client an address belongs to */
export interface MailClient {
  /** Only if the person can open it */
  client: { id: number; name: string } | null;
  /** It's a client, but followed by someone else */
  taken: boolean;
}

/** A row of the list */
export interface MailLine extends MailClient {
  uid: number;
  folder: MailFolder;
  /** Its `Message-ID`, and those it follows on from: what puts two messages in the same thread */
  messageId: string;
  references: string[];
  from: Person;
  to: Person[];
  subject: string;
  at: string;
  seen: boolean;
  answered: boolean;
  hasFiles: boolean;
  /** Whether it was opened; null for a received message, or one sent without tracking */
  opens: EmailOpens | null;
}

export interface MailPage {
  lines: MailLine[];
  /** Unread messages in the whole inbox; 0 for sent ones */
  unread: number;
  /** There are older ones left */
  more: boolean;
}

export interface Conversation {
  /** The rest of the same thread, newest to oldest */
  thread: MailLine[];
  /** Other exchanges with this person, in other threads */
  others: MailLine[];
}

export interface Mail extends MailLine {
  cc: Person[];
  /** Where the reply goes */
  replyTo: Person;
  /** As received: to be shown in <Html>, never in the page */
  html: string;
  /** The person has already asked to see this sender's images */
  showImages: boolean;
  /** Their latest opens, most recent first */
  openLog: string[];
  files: { index: number; name: string; size: number }[];
}

/** Attached to a client: what's needed to undo */
export interface MailAttachment {
  clientId: number;
  eventId: number;
  addedEmail: string | null;
}

/** Written and not sent: to be approved, scheduled, or refused */
export interface WaitingMail {
  id: number;
  state: 'failed' | 'pending' | 'scheduled';
  clientId: number;
  clientName: string;
  subject: string;
  /** When it goes out; null: as soon as possible */
  at: string | null;
  error: string | null;
}

/** Nobody reads these addresses: keeping them for a client would give them the messages of all the others */
const AUTOMATIC =
  /^(?:no|ne-?pas|do-?not|dont)[._-]?(?:reply|repondre|répondre)|^(?:notifications?|mailer-daemon|postmaster|bounces?)(?:[+._-]|@)/i;
export const isAutomatic = (address: string): boolean => AUTOMATIC.test(address);
/** The person's address: the sender, otherwise the reply-to one (a website form writes from “no-reply”) */
export const personalAddress = ({ from, replyTo }: Pick<Mail, 'from' | 'replyTo'>): string | null =>
  [from.address, replyTo.address].find((address) => address && !isAutomatic(address)) ?? null;

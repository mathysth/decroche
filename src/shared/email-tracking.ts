/**
 * Opens of emails sent by Décroche: a one-pixel image, unique to each send, requested when the message is displayed. No
 * link is tracked. No open proves nothing: many mail clients block images.
 */
import type { LeadEventKind, TextLanguage } from './types.js';

export interface EmailOpens {
  sentAt: string;
  /** First and last certain opens */
  openedAt: string | null;
  lastOpenedAt: string | null;
  opens: number;
  /** Image loaded by a machine (Apple Mail, spam filter): they may have opened it, we can't know */
  maybeOpenedAt: string | null;
}

/** Everything Décroche has sent to a client: the last email, and how many they opened in total */
export interface SentEmails {
  sent: number;
  opened: number;
  /** Only loaded by a machine: we can't tell */
  maybe: number;
  last: EmailOpens;
}

/** Have they ever opened an email? “maybe”: a machine loaded the image, maybe them too */
export function everOpened({ opened, maybe }: SentEmails): 'yes' | 'maybe' | 'no' {
  if (opened) return 'yes';
  return maybe ? 'maybe' : 'no';
}

/** Apple Mail preloads all images behind this browser name, with nothing else */
const APPLE_PROXY = 'Mozilla/5.0';
const MACHINE = /bot\b|crawl|spider|scan|curl|wget|python|java\/|go-http|headless/i;
/** Nobody opens an email that fast: it's the spam filter reading it on arrival */
const TOO_FAST_MS = 10_000;

export function isAutomaticLoad(userAgent: string | undefined, sinceSentMs: number): boolean {
  const agent = userAgent?.trim() ?? '';
  return !agent || agent === APPLE_PROXY || MACHINE.test(agent) || sinceSentMs < TOO_FAST_MS;
}

/** End of every email sent by Décroche to someone who hasn't replied yet */
export const STOP_FOOTER: Record<TextLanguage, string> = {
  fr: 'Pas intéressé ? Répondez « stop » et je ne vous écrirai plus.',
  en: 'Not interested? Reply "stop" and I won’t write again.',
};

const REPLIES: readonly LeadEventKind[] = ['email_reply', 'reply_positive', 'meeting_booked'];
/** Once the conversation is under way, offering “stop” on every message would be out of place */
export const needsStopLine = (events: readonly { kind: LeadEventKind }[]): boolean =>
  !events.some(({ kind }) => REPLIES.includes(kind));

const FRENCH = /\b(?:bonjour|vous|votre|vos|nous|je|le|la|les|des|une|est|et|pour|avec|merci)\b/gi;
const ENGLISH = /\b(?:hi|hello|you|your|we|the|and|is|are|for|with|thanks|this|that|my)\b/gi;
/** Language of a text written by hand, so the last line matches it; `usual` when nothing tells */
export function languageOf(text: string, usual: TextLanguage): TextLanguage {
  const count = (pattern: RegExp) => text.match(pattern)?.length ?? 0;
  const [english, french] = [count(ENGLISH), count(FRENCH)];
  return english === french ? usual : english > french ? 'en' : 'fr';
}

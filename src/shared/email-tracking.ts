/**
 * Ouvertures des e-mails envoyés par Décroche : une image d'un pixel, propre à chaque envoi, demandée quand le message
 * s'affiche. Aucun lien n'est suivi. Une absence d'ouverture ne prouve rien : beaucoup de messageries bloquent les images.
 */
import type { LeadEventKind, TextLanguage } from './types.js';

export interface EmailOpens {
  sentAt: string;
  /** Première et dernière ouvertures sûres */
  openedAt: string | null;
  lastOpenedAt: string | null;
  opens: number;
  /** Image chargée par une machine (Apple Mail, antispam) : il l'a peut-être ouvert, on ne peut pas savoir */
  maybeOpenedAt: string | null;
}

/** Tout ce que Décroche a envoyé à un client : le dernier e-mail, et combien il en a ouvert en tout */
export interface SentEmails {
  sent: number;
  opened: number;
  /** Seulement chargés par une machine : on ne peut pas trancher */
  maybe: number;
  last: EmailOpens;
}

/** A-t-il déjà ouvert un e-mail ? « maybe » : une machine a chargé l'image, peut-être lui aussi */
export function everOpened({ opened, maybe }: SentEmails): 'yes' | 'maybe' | 'no' {
  if (opened) return 'yes';
  return maybe ? 'maybe' : 'no';
}

/** Apple Mail précharge toutes les images derrière ce nom de navigateur, sans rien d'autre */
const APPLE_PROXY = 'Mozilla/5.0';
const MACHINE = /bot\b|crawl|spider|scan|curl|wget|python|java\/|go-http|headless/i;
/** Personne n'ouvre un e-mail aussi vite : c'est l'antispam qui le lit à l'arrivée */
const TOO_FAST_MS = 10_000;

export function isAutomaticLoad(userAgent: string | undefined, sinceSentMs: number): boolean {
  const agent = userAgent?.trim() ?? '';
  return !agent || agent === APPLE_PROXY || MACHINE.test(agent) || sinceSentMs < TOO_FAST_MS;
}

/** Fin de chaque e-mail envoyé par Décroche à quelqu'un qui n'a pas encore répondu */
export const STOP_FOOTER: Record<TextLanguage, string> = {
  fr: 'Pas intéressé ? Répondez « stop » et je ne vous écrirai plus.',
  en: 'Not interested? Reply "stop" and I won’t write again.',
};

const REPLIES: readonly LeadEventKind[] = ['email_reply', 'reply_positive', 'meeting_booked'];
/** Une fois la conversation engagée, proposer « stop » à chaque message serait déplacé */
export const needsStopLine = (events: readonly { kind: LeadEventKind }[]): boolean =>
  !events.some(({ kind }) => REPLIES.includes(kind));

const FRENCH = /\b(?:bonjour|vous|votre|vos|nous|je|le|la|les|des|une|est|et|pour|avec|merci)\b/gi;
const ENGLISH = /\b(?:hi|hello|you|your|we|the|and|is|are|for|with|thanks|this|that|my)\b/gi;
/** Langue d'un texte écrit à la main, pour que la dernière ligne aille avec */
export function languageOf(text: string): TextLanguage {
  const count = (pattern: RegExp) => text.match(pattern)?.length ?? 0;
  return count(ENGLISH) > count(FRENCH) ? 'en' : 'fr';
}

/**
 * Classement des messages reçus dans les boîtes d'envoi : réponse d'un prospect, demande d'arrêt (« stop »,
 * désinscription), rebond (adresse invalide) ou réponse automatique (absence). Fonctions pures, testées dans
 * inbound.spec.ts ; la lecture IMAP et les effets sont dans poller.ts.
 */

export type InboundKind = 'reply' | 'unsubscribe' | 'bounce' | 'auto_reply';

export interface InboundMessage {
  /** Adresse de l'expéditeur, en minuscules */
  from: string | null;
  subject: string | null;
  /** Texte du message (partie texte, ou HTML converti) */
  text: string | null;
  /** En-têtes utiles, noms en minuscules (auto-submitted, x-failed-recipients, content-type…) */
  headers: Readonly<Record<string, string>>;
  /** Source brute, pour les rapports de non-remise */
  raw: string;
  inReplyTo: string | null;
  references: readonly string[];
}

const BOUNCE_SENDER = /^(mailer-daemon|postmaster|mail-daemon|mailerdaemon)@/i;
const BOUNCE_SUBJECT =
  /(delivery status notification \((failure|delay)\)|undeliverable|undelivered mail|mail delivery (failed|subsystem)|returned mail|delivery failure|failure notice|non remis|non distribuable|échec de (la )?(remise|distribution))/i;

export function isBounce(message: InboundMessage): boolean {
  if (message.from && BOUNCE_SENDER.test(message.from)) return true;
  const type = message.headers['content-type'] ?? '';
  if (/multipart\/report/i.test(type) && /delivery-status/i.test(type)) return true;
  return !!message.subject && BOUNCE_SUBJECT.test(message.subject) && !!failedRecipient(message);
}

/** Adresse refusée d'après le rapport de non-remise, en minuscules ; null si introuvable */
export function failedRecipient(message: Pick<InboundMessage, 'headers' | 'raw'>): string | null {
  const header = message.headers['x-failed-recipients'];
  const fromHeader = header?.split(/[\s,;]+/).find((value) => value.includes('@'));
  if (fromHeader) return fromHeader.toLowerCase();
  const match =
    /Final-Recipient:\s*rfc822;\s*<?([^\s<>;]+@[^\s<>;]+)>?/i.exec(message.raw) ??
    /Original-Recipient:\s*rfc822;\s*<?([^\s<>;]+@[^\s<>;]+)>?/i.exec(message.raw);
  return match ? match[1]!.toLowerCase() : null;
}

/** Les rebonds simples (rapport sans `delivery-status` lisible) seulement si le statut dit « échec » */
export function isPermanentFailure(raw: string): boolean {
  const action = /^Action:\s*(\w+)/im.exec(raw)?.[1]?.toLowerCase();
  if (action) return action === 'failed';
  const status = /^Status:\s*(\d)\.\d+\.\d+/im.exec(raw)?.[1];
  if (status) return status === '5';
  return true;
}

const AUTO_SUBJECT =
  /^(réponse automatique|reponse automatique|automatic reply|auto(matic)?[- ]?reply|autoreply|out of (the )?office|absent|absence|abwesenheit|i am out|je suis absent)/i;

export function isAutoReply(message: InboundMessage): boolean {
  const auto = message.headers['auto-submitted']?.toLowerCase();
  if (auto && auto !== 'no') return true;
  if (message.headers['x-autoreply'] || message.headers['x-autorespond']) return true;
  if (/auto_reply|auto-reply/i.test(message.headers['precedence'] ?? '')) return true;
  return !!message.subject && AUTO_SUBJECT.test(message.subject.trim());
}

/** Début d'une citation dans une réponse (Gmail, Outlook, Apple Mail, en français et en anglais) */
const QUOTE_START =
  /^(>|le .{3,120} a écrit\s*:?$|on .{3,160} wrote\s*:?$|-{2,}\s*(original message|message d'origine|message original)|de\s*:\s|from\s*:\s|envoyé\s*:|sent\s*:|________________)/i;

/** Nouveau texte d'une réponse, sans la citation de notre e-mail ni la signature mobile */
export function replyText(text: string | null): string {
  if (!text) return '';
  const lines: string[] = [];
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const trimmed = line.trim();
    if (QUOTE_START.test(trimmed)) break;
    if (/^(envoyé de mon|sent from my|get outlook for)/i.test(trimmed)) break;
    lines.push(line);
  }
  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const STOP_LINE =
  /^(stop|unsubscribe|désinscri|desinscri|désabonn|desabonn|ne (plus )?(me |nous )?(plus )?(contacter|écrire|ecrire|recontacter)|retirez|supprimez|merci de ne plus|remove me|please remove)/i;

/** Demande d'arrêt : objet « unsubscribe » (lien List-Unsubscribe) ou réponse qui commence par « stop » */
export function isUnsubscribe(subject: string | null, newText: string): boolean {
  const cleanSubject = (subject ?? '').replace(/^\s*((re|tr|fwd?)\s*:\s*)+/i, '').trim();
  if (/^(unsubscribe|stop|désinscription|desinscription|désabonnement)$/i.test(cleanSubject))
    return true;
  const firstLine =
    newText
      .split('\n')
      .map((line) => line.trim())
      .find(Boolean) ?? '';
  if (firstLine.length <= 80 && STOP_LINE.test(firstLine)) return true;
  return newText.length <= 30 && /\bstop\b/i.test(newText);
}

export function classifyInbound(message: InboundMessage): InboundKind {
  if (isBounce(message)) return 'bounce';
  if (isAutoReply(message)) return 'auto_reply';
  if (isUnsubscribe(message.subject, replyText(message.text))) return 'unsubscribe';
  return 'reply';
}

/** Message-ID cités par la réponse (In-Reply-To puis References), sous la forme `<id>` en minuscules */
export function referencedIds(message: Pick<InboundMessage, 'inReplyTo' | 'references'>): string[] {
  const values = [message.inReplyTo, ...message.references].filter(
    (value): value is string => !!value,
  );
  const ids = values.flatMap((value) => value.match(/<[^<>\s]+>/g) ?? [`<${value.trim()}>`]);
  return [...new Set(ids.map((id) => id.toLowerCase()))];
}

/** Message-ID de l'e-mail d'origine joint à un rapport de non-remise */
export function embeddedMessageIds(raw: string): string[] {
  const ids = [...raw.matchAll(/^Message-ID:\s*(<[^<>\s]+>)/gim)].map((match) =>
    match[1]!.toLowerCase(),
  );
  return [...new Set(ids)];
}

/** Extrait court pour le journal (300 caractères au plus, sur une ligne) */
export function excerptOf(text: string, max = 300): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

/** En-têtes du message (bloc avant la première ligne vide), lignes repliées réunies ; noms en minuscules, 1re valeur */
export function parseHeaderBlock(raw: string): Record<string, string> {
  const end = raw.search(/\r?\n\r?\n/);
  const block = end === -1 ? raw : raw.slice(0, end);
  const headers: Record<string, string> = {};
  let current: string | null = null;
  for (const line of block.split(/\r?\n/)) {
    if (/^[ \t]/.test(line) && current) {
      headers[current] += ` ${line.trim()}`;
      continue;
    }
    const match = /^([!-9;-~]+):\s*(.*)$/.exec(line);
    if (!match) continue;
    const name = match[1]!.toLowerCase();
    if (name in headers) {
      current = null;
      continue;
    }
    headers[name] = match[2]!.trim();
    current = name;
  }
  return headers;
}

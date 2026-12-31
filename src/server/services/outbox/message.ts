/**
 * Mise en forme d'un e-mail envoyé par l'outil : texte brut + HTML, image d'un module dans le premier e-mail,
 * ligne « répondez stop », en-tête List-Unsubscribe en mailto (l'outil est derrière un mot de passe : pas de lien de
 * désinscription public), relances dans le même fil (Re:, In-Reply-To, References). L'image de suivi
 * s'ajoute au départ (deliver.ts), aucun lien n'est réécrit. Fonctions pures, testées dans message.spec.ts.
 */
import { STOP_FOOTER } from '../../../shared/email-tracking.js';
import type { EmailKind, TextLanguage } from '../../../shared/types.js';
import type { EmailImage } from '../../modules/types.js';

export interface ComposeInput {
  step: EmailKind | 'free';
  /** Objet et corps prêts (liens déjà remplacés) */
  subject: string;
  body: string;
  /** Objet du premier e-mail de la séquence, pour les relances (« Re: … ») */
  firstSubject: string | null;
  language: TextLanguage;
  /** Image d'un module, dans le premier e-mail seulement */
  image: EmailImage | null;
  from: { address: string; displayName: string };
  to: string;
  messageId: string;
  /** Message-ID des e-mails déjà partis de la séquence, du plus ancien au plus récent */
  previousMessageIds: readonly string[];
  /** Signature de l'adresse d'envoi, en HTML */
  signature?: string | null;
  /** Dernière ligne « répondez stop » (oui par défaut) */
  stopLine?: boolean;
}

export interface ComposedEmail {
  from: { name: string; address: string };
  to: string;
  subject: string;
  text: string;
  html: string;
  messageId: string;
  inReplyTo: string | null;
  references: string[];
  headers: Record<string, string>;
}

/** Objet d'une relance : « Re: » + objet du premier e-mail (un seul « Re: ») */
export function threadSubject(
  step: ComposeInput['step'],
  subject: string,
  firstSubject: string | null,
): string {
  if (step === 'email_after_call' || !firstSubject) return subject;
  return `Re: ${firstSubject.replace(/^\s*(re\s*:\s*)+/i, '')}`;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Texte brut → HTML sobre : paragraphes, retours à la ligne, liens cliquables tels quels */
export function textToHtml(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .trim()
    .split(/\n{2,}/)
    .map((paragraph) => {
      const html = escapeHtml(paragraph)
        .replace(
          /(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)])/g,
          (url) => `<a href="${url}" style="color:#2554d6">${url}</a>`,
        )
        .replace(/\n/g, '<br>');
      return `<p style="margin:0 0 14px">${html}</p>`;
    })
    .join('\n');
}

const ENTITIES: Record<string, string> = {
  '&nbsp;': ' ',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&amp;': '&',
};
/** Une signature pour la version en texte brut de l'e-mail : ses lignes, sans mise en forme */
export function htmlToText(html: string): string {
  return html
    .replace(/\s+/g, ' ')
    .replace(/<br\s*\/?>|<\/(?:p|div|tr|li|h\d|table)>/gi, '\n')
    .replace(/<\/t[dh]>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(?:nbsp|lt|gt|quot|amp|#39);/g, (entity) => ENTITIES[entity]!)
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

/** Texte d'un message reçu. Avec une image dans le corps, mailparser ne donne que le HTML : le texte en est tiré. */
export function receivedText(mail: { text?: string; html?: string | false }): string | null {
  if (mail.text?.trim()) return mail.text;
  if (!mail.html) return null;
  return htmlToText(mail.html.replace(/<(style|script|title)\b[\s\S]*?<\/\1>/gi, ' ')) || null;
}

function imageHtml(image: EmailImage, language: TextLanguage): string {
  const img = `<img src="${escapeHtml(image.url)}" width="${image.width}" height="${image.height}" alt="${escapeHtml(image.alt[language])}" style="display:block;max-width:100%;height:auto;border:0;border-radius:6px">`;
  return image.linkUrl
    ? `<p style="margin:0 0 14px"><a href="${escapeHtml(image.linkUrl)}">${img}</a></p>`
    : `<p style="margin:0 0 14px">${img}</p>`;
}

/** Adresse de la boîte d'envoi pour List-Unsubscribe : une réponse « unsubscribe » est lue comme un « stop » */
export function listUnsubscribe(address: string): string {
  return `<mailto:${address}?subject=unsubscribe>`;
}

/** Domaine de l'adresse d'envoi, pour fabriquer les Message-ID */
export function domainOf(address: string): string {
  return address.split('@')[1]?.toLowerCase() || 'localhost';
}

/** Image d'un pixel en fin de message, dont le chargement dit qu'il a été ouvert */
export function withPixel(html: string, url: string): string {
  return `${html}\n<img src="${escapeHtml(url)}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0">`;
}

export function composeEmail(input: ComposeInput): ComposedEmail {
  const footer = input.stopLine === false ? null : STOP_FOOTER[input.language];
  const body = input.body.trim();
  const image =
    input.step === 'email_after_call' && input.image ? imageHtml(input.image, input.language) : '';
  const signature = input.signature?.trim() ?? '';
  const html = [
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1f2328">',
    textToHtml(body),
    image,
    signature && `<div style="margin:18px 0 0">${signature}</div>`,
    footer && `<p style="margin:18px 0 0;font-size:13px;color:#6b7280">${escapeHtml(footer)}</p>`,
    '</div>',
  ]
    .filter(Boolean)
    .join('\n');
  const previous = [...input.previousMessageIds];
  return {
    from: { name: input.from.displayName, address: input.from.address },
    to: input.to,
    subject: threadSubject(input.step, input.subject, input.firstSubject),
    text: `${[body, htmlToText(signature), footer && `--\n${footer}`].filter(Boolean).join('\n\n')}\n`,
    html,
    messageId: input.messageId,
    inReplyTo: previous.at(-1) ?? null,
    references: previous,
    headers: { 'List-Unsubscribe': listUnsubscribe(input.from.address) },
  };
}

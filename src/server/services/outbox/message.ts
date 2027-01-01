/**
 * Formatting of an e-mail sent by the tool: plain text + HTML, a module's image in the first e-mail, “reply stop” line,
 * List-Unsubscribe header as mailto (the tool is behind a password: no public unsubscribe link), follow-ups in the same
 * thread (Re:, In-Reply-To, References). The tracking image is added on sending (deliver.ts), no link is rewritten.
 * Pure functions, tested in message.spec.ts.
 */
import { STOP_FOOTER } from '../../../shared/email-tracking.js';
import type { EmailKind, TextLanguage } from '../../../shared/types.js';
import type { EmailImage } from '../../modules/types.js';

export interface ComposeInput {
  step: EmailKind | 'free';
  /** Subject and body ready (links already replaced) */
  subject: string;
  body: string;
  /** Subject of the first e-mail of the sequence, for follow-ups (“Re: …”) */
  firstSubject: string | null;
  language: TextLanguage;
  /** A module's image, in the first e-mail only */
  image: EmailImage | null;
  from: { address: string; displayName: string };
  to: string;
  messageId: string;
  /** Message-IDs of the sequence's e-mails already sent, from oldest to newest */
  previousMessageIds: readonly string[];
  /** Signature of the sending address, in HTML */
  signature?: string | null;
  /** Last “reply stop” line (yes by default) */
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

/** Subject of a follow-up: “Re: ” + subject of the first e-mail (a single “Re:”) */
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

/** Plain text → simple HTML: paragraphs, line breaks, clickable links as is */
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
/** A signature for the plain text version of the e-mail: its lines, without formatting */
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

/**
 * Text of a received message. With an image in the body, mailparser only gives the HTML: the text is extracted from it.
 */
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

/** Sending mailbox address for List-Unsubscribe: an “unsubscribe” reply is read as a “stop” */
export function listUnsubscribe(address: string): string {
  return `<mailto:${address}?subject=unsubscribe>`;
}

/** Domain of the sending address, to build Message-IDs */
export function domainOf(address: string): string {
  return address.split('@')[1]?.toLowerCase() || 'localhost';
}

/** Image of a pixel at the end of the message, whose loading says it was opened */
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

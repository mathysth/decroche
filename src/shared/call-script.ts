/**
 * Structured call script: opening, reason for the call, questions, offer, objections, closing.
 *
 * The script is still stored as plain text (texts table), editable by hand: each section starts with a “## Title” line,
 * one sentence per line. Objections are written “• “Objection”” followed by “→ answer” lines. formatCallScript writes
 * this text on the server side; parseCallScript reads it back in the interface to show it as a card. An old script
 * without titles (before) is not recognised: the interface shows it as is.
 */
import type { TextLanguage } from './types.js';

export const CALL_SCRIPT_SECTIONS = [
  'opener',
  'reason',
  'discovery',
  'value',
  'objections',
  'close',
] as const;
export type CallScriptSectionId = (typeof CALL_SCRIPT_SECTIONS)[number];

export const CALL_SCRIPT_TITLES: Record<TextLanguage, Record<CallScriptSectionId, string>> = {
  fr: {
    opener: 'Ouverture',
    reason: 'Raison de l’appel',
    discovery: 'Questions',
    value: 'Proposition',
    objections: 'Objections',
    close: 'Conclusion',
  },
  en: {
    opener: 'Opener',
    reason: 'Reason for the call',
    discovery: 'Questions',
    value: 'Value',
    objections: 'Objections',
    close: 'Close',
  },
};

/** Model output: only strings and lists of strings (strict schema with no optional field) */
export interface CallScriptOutput {
  opener: string[];
  reason: string[];
  discovery: string[];
  value: string[];
  objections: { objection: string; answer: string[] }[];
  close: string[];
}

export interface CallScriptObjection {
  objection: string;
  answer: string[];
}

export interface CallScriptSection {
  /** null: unknown title, added by hand */
  id: CallScriptSectionId | null;
  title: string;
  lines: string[];
  objections: CallScriptObjection[];
}

/** One sentence per line: splits after . ? ! … followed by a capital letter, without touching short abbreviations */
export function splitSentences(text: string): string[] {
  return text
    .split('\n')
    .flatMap((line) =>
      line.split(/(?<=[.?!…])(?<!\b(?:M|Mme|Mlle|Me|Dr|St|Ste)\.)\s+(?=[«"A-ZÀ-ÖØ-Þ])/u),
    )
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

const clean = (lines: readonly string[]) => lines.flatMap(splitSentences);
const unquote = (text: string) =>
  text
    .replace(/^[«"“\s]+/u, '')
    .replace(/[»"”\s]+$/u, '')
    .trim();

/** Editable text of the script; the opening keeps one variant per line (no re-splitting) */
export function formatCallScript(output: CallScriptOutput, language: TextLanguage): string {
  const titles = CALL_SCRIPT_TITLES[language];
  const blocks: string[] = [];
  const push = (id: CallScriptSectionId, lines: string[]) => {
    if (lines.length > 0) blocks.push([`## ${titles[id]}`, ...lines].join('\n'));
  };
  push('opener', output.opener.map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean));
  push('reason', clean(output.reason));
  push('discovery', clean(output.discovery));
  push('value', clean(output.value));
  push(
    'objections',
    output.objections
      .filter((item) => item.objection.trim())
      .flatMap((item) => [
        `• « ${unquote(item.objection.replace(/\s+/g, ' '))} »`,
        ...clean(item.answer).map((line) => `→ ${line}`),
      ]),
  );
  push('close', clean(output.close));
  return blocks.join('\n\n');
}

function sectionId(title: string): CallScriptSectionId | null {
  const key = title.toLowerCase().replace(/[’']/g, "'").trim();
  for (const language of ['fr', 'en'] as const)
    for (const id of CALL_SCRIPT_SECTIONS)
      if (CALL_SCRIPT_TITLES[language][id].toLowerCase().replace(/[’']/g, "'") === key) return id;
  return null;
}

/** Reads the script text back; null when it has no “##” title (old script, free text) */
export function parseCallScript(body: string): CallScriptSection[] | null {
  const sections: CallScriptSection[] = [];
  let current: CallScriptSection | null = null;
  for (const raw of body.split('\n')) {
    const line = raw.trim();
    const heading = /^#{2,3}\s+(.+)$/.exec(line);
    if (heading) {
      const title = (heading[1] ?? '').trim();
      current = { id: sectionId(title), title, lines: [], objections: [] };
      sections.push(current);
      continue;
    }
    if (!line || !current) continue;
    if (current.id === 'objections') {
      const answer = /^(→|->)\s*(.*)$/.exec(line);
      const last = current.objections.at(-1);
      if (answer && last) last.answer.push((answer[2] ?? '').trim());
      else if (answer) current.lines.push((answer[2] ?? '').trim());
      else
        current.objections.push({ objection: unquote(line.replace(/^[•\-*]\s*/, '')), answer: [] });
      continue;
    }
    current.lines.push(line.replace(/^[•\-*]\s+/, ''));
  }
  if (sections.length === 0) return null;
  // Text written by hand before the first title: kept in a section without a title
  const preamble = body.slice(0, body.search(/^\s*#{2,3}\s/m)).trim();
  if (preamble)
    sections.unshift({ id: null, title: '', lines: splitSentences(preamble), objections: [] });
  return sections;
}

/**
 * Script d'appel structuré : ouverture, raison de l'appel, questions, proposition, objections, conclusion.
 *
 * Le script reste stocké en texte brut (table texts), modifiable à la main : chaque partie commence par une ligne
 * « ## Titre », une phrase par ligne. Les objections s'écrivent « • « Objection » » suivie de lignes « → réponse ».
 * formatCallScript écrit ce texte côté serveur ; parseCallScript le relit dans l'interface pour l'afficher en carte.
 * Un ancien script sans titres (avant) n'est pas reconnu : l'interface l'affiche tel quel.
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

/** Sortie du modèle : uniquement des chaînes et des listes de chaînes (schéma strict sans champ facultatif) */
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
  /** null : titre inconnu, ajouté à la main */
  id: CallScriptSectionId | null;
  title: string;
  lines: string[];
  objections: CallScriptObjection[];
}

/** Une phrase par ligne : coupe après . ? ! … suivis d'une majuscule, sans toucher aux abréviations courtes */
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

/** Texte éditable du script ; l'ouverture garde une variante par ligne (sans redécoupage) */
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

/** Relit le texte du script ; null quand il n'a aucun titre « ## » (ancien script, texte libre) */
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
  // Texte écrit à la main avant le premier titre : gardé dans une partie sans titre
  const preamble = body.slice(0, body.search(/^\s*#{2,3}\s/m)).trim();
  if (preamble)
    sections.unshift({ id: null, title: '', lines: splitSentences(preamble), objections: [] });
  return sections;
}

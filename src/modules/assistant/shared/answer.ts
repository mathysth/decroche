/** Une réponse de l'assistant : les mêmes marques que nos textes mis en forme, plus les tableaux et les clients cités */
import { parseRichText, type RichBlock, type RichSpan } from '../../../sdk/shared.js';
import { CLIENT_REF } from './assistant.js';

export type AnswerBlock = RichBlock | { type: 'table'; head: RichSpan[][]; rows: RichSpan[][][] };
export type AnswerPiece = { text: string; clientId?: number };

const ROW = /^\s*\|.*\|\s*$/;
const RULE = /^[\s|:-]+$/;
/** Le trait d'un client cité n'est pas un bord de case */
const cellsOf = (line: string): string[] =>
  line
    .trim()
    .slice(1, -1)
    .split(/(?<!\[\[\d+)\|/)
    .map((cell) => cell.trim());

const spansOf = (text: string): RichSpan[] => {
  const [block] = parseRichText(text);
  return block && 'spans' in block ? block.spans : [{ text, bold: false, italic: false }];
};

export function parseAnswer(value: string): AnswerBlock[] {
  const blocks: AnswerBlock[] = [];
  let prose: string[] = [];
  let table: string[] = [];
  const flush = () => {
    if (prose.length) blocks.push(...parseRichText(prose.join('\n')));
    prose = [];
    const [head, rule, ...rows] = table;
    // Sans sa ligne de tirets, il est encore en train de s'écrire
    if (head && rule && RULE.test(rule)) {
      const width = cellsOf(head).length;
      blocks.push({
        type: 'table',
        head: cellsOf(head).map(spansOf),
        rows: rows.map((row) =>
          Array.from({ length: width }, (_, index) => spansOf(cellsOf(row)[index] ?? '')),
        ),
      });
    }
    table = [];
  };
  for (const line of value.split('\n')) {
    if (ROW.test(line)) {
      if (!table.length) flush();
      table.push(line);
    } else {
      if (table.length) flush();
      prose.push(line);
    }
  }
  flush();
  return blocks;
}

/** « Rappelle [[12|Péniche Amarante]] » : le texte, puis le client */
export function piecesOf(text: string): AnswerPiece[] {
  const pieces: AnswerPiece[] = [];
  let from = 0;
  for (const match of text.matchAll(CLIENT_REF)) {
    if (match.index > from) pieces.push({ text: text.slice(from, match.index) });
    pieces.push({ text: match[2]!, clientId: Number(match[1]) });
    from = match.index + match[0].length;
  }
  if (from < text.length) pieces.push({ text: text.slice(from) });
  return pieces;
}

/** À coller ailleurs : les clients par leur nom */
export const plainAnswer = (value: string): string => value.replace(CLIENT_REF, '$2');

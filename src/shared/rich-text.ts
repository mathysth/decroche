/**
 * Formatted text: stored as plain text with a few Markdown marks (`## title`, `- bullet`, `1. number`, `**bold**`,
 * `_italic_`), one line per paragraph. Older texts, the AI and the call script therefore read the same format, and
 * opening then saving a text without touching it returns it identical.
 */

/**
 * rich: headings, lists, bold and italic; blocks: headings and lists only (call script); plain: text sent or copied as
 * is (email, description), with no formatting at all.
 */
export type RichTextMode = 'rich' | 'blocks' | 'plain';

export interface RichSpan {
  text: string;
  bold: boolean;
  italic: boolean;
}

export type RichBlock =
  | { type: 'paragraph'; spans: RichSpan[] }
  | { type: 'heading'; level: number; spans: RichSpan[] }
  | { type: 'bullets'; items: RichSpan[][] }
  | { type: 'numbers'; start: number; items: RichSpan[][] };

const BOLD = /\*\*(?=\S)(.+?)(?<=\S)\*\*/u;
/** Between two word edges: “nom_de_fichier” is not italic */
const ITALIC = /(?<![\p{L}\p{N}_])_(?=[^\s_])(.+?)(?<=[^\s_])_(?![\p{L}\p{N}_])/u;

function parseSpans(text: string, marks: boolean, bold = false, italic = false): RichSpan[] {
  if (!text) return [];
  const found = marks
    ? ([!bold && BOLD.exec(text), !italic && ITALIC.exec(text)] as const)
    : ([null, null] as const);
  const [b, i] = found;
  const match = b && (!i || b.index <= i.index) ? b : i;
  if (!match) return [{ text, bold, italic }];
  const isBold = match === b;
  return [
    ...parseSpans(text.slice(0, match.index), marks, bold, italic),
    ...parseSpans(match[1]!, marks, bold || isBold, italic || !isBold),
    ...parseSpans(text.slice(match.index + match[0].length), marks, bold, italic),
  ];
}

export function parseRichText(value: string, mode: RichTextMode = 'rich'): RichBlock[] {
  const marks = mode === 'rich';
  const blocks: RichBlock[] = [];
  for (const line of value.replace(/\r\n?/g, '\n').split('\n')) {
    const last = blocks[blocks.length - 1];
    const heading = mode !== 'plain' && /^(#{1,3}) (.+)$/.exec(line);
    const bullet = mode !== 'plain' && /^- (.*)$/.exec(line);
    const number = mode !== 'plain' && /^([1-9]\d{0,3})\. (.*)$/.exec(line);
    if (heading) {
      const spans = parseSpans(heading[2]!, marks);
      blocks.push({ type: 'heading', level: heading[1]!.length, spans });
    } else if (bullet) {
      const spans = parseSpans(bullet[1]!, marks);
      if (last?.type === 'bullets') last.items.push(spans);
      else blocks.push({ type: 'bullets', items: [spans] });
    } else if (number) {
      const value = Number(number[1]);
      const spans = parseSpans(number[2]!, marks);
      if (last?.type === 'numbers' && value === last.start + last.items.length)
        last.items.push(spans);
      else blocks.push({ type: 'numbers', start: value, items: [spans] });
    } else blocks.push({ type: 'paragraph', spans: parseSpans(line, marks) });
  }
  return blocks;
}

/** Mark stuck to the word: edge spaces stay outside, otherwise it would not be read back */
function wrap(text: string, mark: string): string {
  const [, before, core, after] = /^(\s*)(.*?)(\s*)$/su.exec(text)!;
  return core ? `${before}${mark}${core}${mark}${after}` : text;
}

/** Consecutive bold pieces share a single pair of marks */
function writeSpans(spans: readonly RichSpan[]): string {
  const runs: { text: string; bold: boolean }[] = [];
  for (const span of spans) {
    const text = span.italic ? wrap(span.text, '_') : span.text;
    const last = runs[runs.length - 1];
    if (last?.bold === span.bold) last.text += text;
    else runs.push({ text, bold: span.bold });
  }
  return runs.map((run) => (run.bold ? wrap(run.text, '**') : run.text)).join('');
}

export function writeRichText(blocks: readonly RichBlock[]): string {
  return blocks
    .flatMap((block) => {
      if (block.type === 'heading') return `${'#'.repeat(block.level)} ${writeSpans(block.spans)}`;
      if (block.type === 'bullets') return block.items.map((item) => `- ${writeSpans(item)}`);
      if (block.type === 'numbers')
        return block.items.map((item, index) => `${block.start + index}. ${writeSpans(item)}`);
      return writeSpans(block.spans);
    })
    .join('\n');
}

/** On one line and without marks, for an excerpt */
export function richTextExcerpt(value: string): string {
  return parseRichText(value)
    .flatMap((block) => ('items' in block ? block.items : [block.spans]))
    .map((spans) => spans.map((span) => span.text).join(''))
    .filter(Boolean)
    .reduce((text, line) => {
      if (!text) return line;
      return `${text}${/[.,;:!?…]$/.test(text) ? '' : ','} ${line}`;
    }, '');
}

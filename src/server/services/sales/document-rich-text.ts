import { parseRichText, type RichSpan } from '../../../shared/rich-text.js';
import { escapeHtml } from '../outbox/message.js';

function inline(spans: RichSpan[]): string {
  return spans
    .map(({ text, bold, italic }) => {
      const escaped = escapeHtml(text);
      const formatted = italic ? `<em>${escaped}</em>` : escaped;
      return bold ? `<strong>${formatted}</strong>` : formatted;
    })
    .join('');
}

export function documentRichText(value: string): string {
  return parseRichText(value)
    .map((block) => {
      if (block.type === 'paragraph') return `<p>${inline(block.spans) || '<br>'}</p>`;
      if (block.type === 'heading') {
        const heading = `h${block.level + 2}`;
        return `<${heading}>${inline(block.spans)}</${heading}>`;
      }
      const items = block.items.map((item) => `<li>${inline(item)}</li>`).join('');
      return block.type === 'bullets'
        ? `<ul>${items}</ul>`
        : `<ol start="${block.start}">${items}</ol>`;
    })
    .join('');
}

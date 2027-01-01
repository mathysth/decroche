/** What we can show of a file, without ever running it: no HTML or SVG, only pages and images */
import type { IconName } from '../Icon.vue';

export type FileKind = 'pdf' | 'image' | 'sheet' | 'text';

const NAMES: [FileKind, RegExp][] = [
  ['pdf', /\.pdf$/i],
  ['image', /\.(?:png|jpe?g|gif|webp|avif)$/i],
  ['sheet', /\.xls[xm]$/i],
  ['text', /\.(?:txt|csv|md|log|ics|vcf|json)$/i],
];
/** From its name: says whether “View” makes sense, before downloading it */
export const kindByName = (name: string): FileKind | null =>
  NAMES.find(([, pattern]) => pattern.test(name))?.[0] ?? null;

export function iconByName(name: string): IconName {
  const kind = kindByName(name);
  return kind === 'image' ? 'image' : kind === 'sheet' ? 'table' : 'file';
}

const ascii = (bytes: Uint8Array, from: number, to: number): string =>
  String.fromCharCode(...bytes.subarray(from, to));
/** Type of an image from its first bytes: its name can lie */
export function imageType(bytes: Uint8Array): string | null {
  if (bytes[0] === 0x89 && ascii(bytes, 1, 4) === 'PNG') return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (ascii(bytes, 0, 4) === 'GIF8') return 'image/gif';
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') return 'image/webp';
  if (ascii(bytes, 4, 12) === 'ftypavif') return 'image/avif';
  return null;
}

/* ---- Small version (thumb.ts reads it, <FileThumb> shows it) ---------------------------------------------------------- */
export type Thumb =
  | { kind: 'image'; image: Blob }
  | { kind: 'sheet'; rows: { text: string; bold: boolean }[][] }
  | { kind: 'text'; text: string };
export const THUMB_COLUMNS = 4;
/** Beyond this, a thumbnail isn't worth what it makes you download */
const THUMB_BYTES = 12 * 1024 * 1024;
export const hasThumb = ({ name, size }: { name: string; size: number }): boolean =>
  size <= THUMB_BYTES && kindByName(name) !== null;

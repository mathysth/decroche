/**
 * Ce qu'on reconnaît dans un fichier ou un texte collé, avant de l'importer : une liste d'adresses, ou un tableau
 * avec ses colonnes. La lecture est celle du serveur (shared/csv.ts), pour annoncer ce qu'il fera
 * vraiment. Pur, testé dans read-import.spec.ts.
 */
import {
  csvToImportRows,
  parseCsv,
  urlsToImportRows,
  type CsvSeparator,
  type ImportField,
} from '../../../shared/csv';
import type { ImportRow } from '../../../shared/types';

export interface ImportReading {
  kind: 'addresses' | 'table';
  /** Texte à envoyer ; un tableau copié depuis un tableur a été réécrit en CSV */
  text: string;
  rows: ImportRow[];
  /** Colonnes reconnues, dans l'ordre du fichier (tableau seulement) */
  fields: ImportField[];
}

const linesOf = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));

/** Une adresse de site seule sur sa ligne : « chateau-alma.fr », « https://… » */
const isAddress = (line: string) =>
  /^(?:https?:\/\/)?[^\s,;@]+\.[a-z]{2,}(?:[/?#][^\s;]*)?$/i.test(line);

/** Copié depuis un tableur : des tabulations entre les colonnes, que le serveur ne lit pas */
const fromTabs = (text: string) =>
  parseCsv(text, '\t' as CsvSeparator)
    .map((cells) => cells.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(';'))
    .join('\n');

/** Un client se reconnaît à l'un de ces champs ; une ville ou une note seule ne suffit pas (server/routes/imports.ts) */
const IDENTIFYING: readonly ImportField[] = ['name', 'website', 'email', 'phone'];
export const isUsable = ({ fields }: ImportReading): boolean =>
  fields.some((field) => IDENTIFYING.includes(field));

/** Texte d'un fichier ; Excel enregistre souvent en Windows-1252. null : ce n'est pas du texte (classeur, PDF) */
export function decodeFile(bytes: ArrayBuffer): string | null {
  if (new Uint8Array(bytes).includes(0)) return null;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** null : rien à lire */
export function readImport(raw: string): ImportReading | null {
  const lines = linesOf(raw);
  if (!lines.length) return null;
  if (lines.every(isAddress))
    return { kind: 'addresses', text: raw, rows: urlsToImportRows(raw), fields: ['website'] };

  const text = lines[0]!.includes('\t') ? fromTabs(raw) : raw;
  const { rows, mapping } = csvToImportRows(text);
  const fields = (Object.entries(mapping) as [ImportField, number][])
    .sort(([, a], [, b]) => a - b)
    .map(([field]) => field);
  return { kind: 'table', text, rows, fields };
}

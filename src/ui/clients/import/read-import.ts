/**
 * What is recognized in a file or pasted text before importing it: a list of addresses, or a table with its columns.
 * The reading is the server's (shared/csv.ts), to announce what it will really do. Pure, tested in read-import.spec.ts.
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
  /** Text to send; a table copied from a spreadsheet has been rewritten as CSV */
  text: string;
  rows: ImportRow[];
  /** Recognized columns, in file order (table only) */
  fields: ImportField[];
}

const linesOf = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));

/** A website address alone on its line: “chateau-alma.fr”, “https://…” */
const isAddress = (line: string) =>
  /^(?:https?:\/\/)?[^\s,;@]+\.[a-z]{2,}(?:[/?#][^\s;]*)?$/i.test(line);

/** Copied from a spreadsheet: tabs between columns, which the server doesn't read */
const fromTabs = (text: string) =>
  parseCsv(text, '\t' as CsvSeparator)
    .map((cells) => cells.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(';'))
    .join('\n');

/** A client is recognized by one of these fields; a city or a note alone isn't enough (server/routes/imports.ts) */
const IDENTIFYING: readonly ImportField[] = ['name', 'website', 'email', 'phone'];
export const isUsable = ({ fields }: ImportReading): boolean =>
  fields.some((field) => IDENTIFYING.includes(field));

/** A file's text; Excel often saves in Windows-1252. null: it isn't text (workbook, PDF) */
export function decodeFile(bytes: ArrayBuffer): string | null {
  if (new Uint8Array(bytes).includes(0)) return null;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** null: nothing to read */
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

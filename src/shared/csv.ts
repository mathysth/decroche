/**
 * Reading and writing CSV for lead import and exports. Separator “,” or “;” detected, doubled quotes, BOM and Windows
 * line endings tolerated. Pure functions, tested in csv.spec.ts.
 */
import type { ImportRow } from './types.js';
import { normalizeEmail, normalizeUrl, simplifyText } from './normalize.js';

export type CsvSeparator = ',' | ';';

/** Most frequent separator outside quotes on the first non-empty line */
export function detectSeparator(text: string): CsvSeparator {
  const firstLine =
    text
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .find((line) => line.trim() !== '') ?? '';
  let commas = 0;
  let semicolons = 0;
  let quoted = false;
  for (const char of firstLine) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && char === ',') commas += 1;
    else if (!quoted && char === ';') semicolons += 1;
  }
  return semicolons > commas ? ';' : ',';
}

/** Rows and cells of a CSV (lenient RFC 4180); empty rows are ignored */
export function parseCsv(
  text: string,
  separator: CsvSeparator = detectSeparator(text),
): string[][] {
  const source = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i]!;
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += char;
    } else if (char === '"' && cell.trim() === '') {
      cell = '';
      quoted = true;
    } else if (char === separator) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += char;
  }
  row.push(cell);
  rows.push(row);
  return rows
    .map((cells) => cells.map((value) => value.trim()))
    .filter((cells) => cells.some((value) => value !== ''));
}

export type ImportField = keyof ImportRow;

/** Recognised headers, simplified (lowercase, no accents or punctuation) */
const HEADER_SYNONYMS: Record<ImportField, readonly string[]> = {
  name: [
    'nom',
    'name',
    'etablissement',
    'raison sociale',
    'studio',
    'lieu',
    'salle',
    'entreprise',
    'societe',
    'company',
    'business',
    'nom de l etablissement',
    'title',
    'titre',
  ],
  website: [
    'site',
    'website',
    'url',
    'web',
    'site web',
    'site internet',
    'lien',
    'link',
    'domain',
    'domaine',
  ],
  email: ['email', 'e mail', 'mail', 'courriel', 'adresse e mail', 'adresse mail', 'emails'],
  phone: [
    'telephone',
    'tel',
    'phone',
    'mobile',
    'portable',
    'numero',
    'phone number',
    'numero de telephone',
  ],
  city: ['ville', 'city', 'commune', 'localite', 'town', 'locality'],
  notes: [
    'notes',
    'note',
    'commentaire',
    'commentaires',
    'comment',
    'comments',
    'remarques',
    'remarque',
  ],
};

export type ColumnMapping = Partial<Record<ImportField, number>>;

function headerField(header: string): ImportField | null {
  const simple = simplifyText(header);
  if (!simple) return null;
  for (const [field, synonyms] of Object.entries(HEADER_SYNONYMS) as [
    ImportField,
    readonly string[],
  ][]) {
    if (synonyms.includes(simple)) return field;
  }
  // “Site web du studio”, “Téléphone fixe”: a keyword at the start of the header is enough
  for (const [field, synonyms] of Object.entries(HEADER_SYNONYMS) as [
    ImportField,
    readonly string[],
  ][]) {
    if (synonyms.some((synonym) => synonym.length >= 3 && simple.startsWith(`${synonym} `)))
      return field;
  }
  return null;
}

const PHONE_LIKE = /^\+?[\d\s().-]{8,20}$/;

/**
 * CSV columns: from the header row if it contains at least one recognised one, otherwise from the content of the first
 * rows (URL → website, “@” → email, digits → phone, first free text → name).
 */
export function detectColumns(rows: string[][]): { mapping: ColumnMapping; hasHeader: boolean } {
  const header = rows[0] ?? [];
  const mapping: ColumnMapping = {};
  // A row that contains an address, an email or a number is a data row, not a header
  const looksLikeData = header.some(
    (cell) =>
      normalizeEmail(cell) !== null ||
      /^https?:\/\//i.test(cell) ||
      /\.[a-z]{2,}(\/|$)/i.test(cell) ||
      PHONE_LIKE.test(cell),
  );
  if (!looksLikeData) {
    header.forEach((cell, index) => {
      const field = headerField(cell);
      if (field && mapping[field] === undefined) mapping[field] = index;
    });
    if (Object.keys(mapping).length > 0) return { mapping, hasHeader: true };
  }

  const sample = rows.slice(0, 20);
  const width = Math.max(0, ...sample.map((row) => row.length));
  const share = (index: number, test: (value: string) => boolean): number => {
    const values = sample.map((row) => row[index] ?? '').filter((value) => value !== '');
    return values.length === 0 ? 0 : values.filter(test).length / values.length;
  };
  for (let index = 0; index < width; index += 1) {
    if (mapping.email === undefined && share(index, (v) => normalizeEmail(v) !== null) >= 0.6)
      mapping.email = index;
    else if (
      mapping.website === undefined &&
      share(
        index,
        (v) => /\./.test(v) && !v.includes('@') && normalizeUrl(v) !== null && !PHONE_LIKE.test(v),
      ) >= 0.6
    )
      mapping.website = index;
    else if (mapping.phone === undefined && share(index, (v) => PHONE_LIKE.test(v)) >= 0.6)
      mapping.phone = index;
  }
  for (let index = 0; index < width; index += 1) {
    if (Object.values(mapping).includes(index)) continue;
    if (mapping.name === undefined && share(index, (v) => /[a-zà-ÿ]/i.test(v)) >= 0.6)
      mapping.name = index;
  }
  return { mapping, hasHeader: false };
}

/** Leads from a CSV: detected columns, empty cells → null */
export function csvToImportRows(text: string): {
  rows: ImportRow[];
  mapping: ColumnMapping;
  separator: CsvSeparator;
} {
  const separator = detectSeparator(text);
  const table = parseCsv(text, separator);
  const { mapping, hasHeader } = detectColumns(table);
  const body = hasHeader ? table.slice(1) : table;
  const rows = body.map((cells) => {
    const row: ImportRow = {};
    for (const [field, index] of Object.entries(mapping) as [ImportField, number][]) {
      const value = cells[index]?.trim();
      row[field] = value ? value : null;
    }
    return row;
  });
  return { rows, mapping, separator };
}

/** One URL per line from a text area (empty lines and “#” comments ignored) */
export function urlsToImportRows(text: string): ImportRow[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'))
    .map((line) => ({ website: line }));
}

/** Escaped CSV cell (“;” as separator, for French Excel) */
function csvCell(value: unknown, separator: CsvSeparator): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  // No formula interpreted when opened in a spreadsheet (a number “+41 79 123 45 67” is not one)
  const safe = /^[=+\-@\t\r]/.test(text) && !/^\+\d[\d ]*$/.test(text) ? `'${text}` : text;
  return /["\n\r]/.test(safe) || safe.includes(separator) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(
  header: readonly string[],
  rows: readonly unknown[][],
  separator: CsvSeparator = ';',
): string {
  const lines = [header, ...rows].map((row) =>
    row.map((value) => csvCell(value, separator)).join(separator),
  );
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

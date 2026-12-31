/**
 * Lecture et écriture de CSV pour l'import des prospects et les exports. Séparateur « , » ou « ; » détecté, guillemets
 * doublés, BOM et fins de ligne Windows tolérés. Fonctions pures, testées dans csv.spec.ts.
 */
import type { ImportRow } from './types.js';
import { normalizeEmail, normalizeUrl, simplifyText } from './normalize.js';

export type CsvSeparator = ',' | ';';

/** Séparateur le plus fréquent hors guillemets sur la première ligne non vide */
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

/** Lignes et cellules d'un CSV (RFC 4180 tolérant) ; les lignes vides sont ignorées */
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

/** En-têtes reconnus, simplifiés (minuscules, sans accents ni ponctuation) */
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
  // « Site web du studio », « Téléphone fixe » : un mot-clé en tête d'en-tête suffit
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
 * Colonnes du CSV : d'après la ligne d'en-tête si elle en contient au moins une reconnue, sinon d'après le contenu
 * des premières lignes (URL → site, « @ » → e-mail, chiffres → téléphone, premier texte libre → nom).
 */
export function detectColumns(rows: string[][]): { mapping: ColumnMapping; hasHeader: boolean } {
  const header = rows[0] ?? [];
  const mapping: ColumnMapping = {};
  // Une ligne qui contient une adresse, un e-mail ou un numéro est une ligne de données, pas d'en-tête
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

/** Prospects d'un CSV : colonnes détectées, cellules vides → null */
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

/** URL par ligne d'une zone de texte (lignes vides et commentaires « # » ignorés) */
export function urlsToImportRows(text: string): ImportRow[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'))
    .map((line) => ({ website: line }));
}

/** Cellule CSV échappée (« ; » comme séparateur, pour Excel en français) */
function csvCell(value: unknown, separator: CsvSeparator): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  // Pas de formule interprétée à l'ouverture dans un tableur
  // (un numéro « +41 79 123 45 67 » n'en est pas une)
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

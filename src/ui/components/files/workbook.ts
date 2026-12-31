/** Un fichier .xlsx lu dans le navigateur : ses feuilles, leurs textes et leurs liens. Ni macros ni calculs. */
import { safeUrl } from '../../../shared/safe-url';
import { columnOf, formatOf, numberText, type CellFormat } from './cells';
import { openZip } from './unzip';

export interface Cell {
  text: string;
  url: string | null;
  bold: boolean;
  number: boolean;
}
export interface Sheet {
  name: string;
  rows: (Cell | undefined)[][];
  /** Il y en a plus que ce qu'on montre */
  cut: boolean;
}

const MAX_ROWS = 1000;
const MAX_COLUMNS = 100;

/** Le préfixe des balises change d'un logiciel à l'autre */
const all = (node: Document | Element, name: string) => [...node.getElementsByTagNameNS('*', name)];
const attribute = (node: Element, name: string): string | null =>
  [...node.attributes].find(({ localName }) => localName === name)?.value ?? null;
const relation = (node: Element): string | null =>
  [...node.attributes].find(({ name }) => /^\w+:id$/.test(name))?.value ?? null;
/** Sans la prononciation que le japonais écrit au-dessus */
const textOf = (node: Element): string =>
  all(node, 't')
    .filter((text) => (text.parentNode as Element | null)?.localName !== 'rPh')
    .map((text) => text.textContent)
    .join('');

function pathFrom(folder: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = folder.split('/');
  for (const part of target.split('/'))
    if (part === '..') parts.pop();
    else if (part !== '.') parts.push(part);
  return parts.join('/');
}

export async function readWorkbook(bytes: Uint8Array, locale: string): Promise<Sheet[]> {
  const read = openZip(bytes);
  const xml = async (name: string): Promise<Document | null> => {
    const source = await read(name);
    return source === null ? null : new DOMParser().parseFromString(source, 'application/xml');
  };
  const targets = async (folder: string, file: string) =>
    new Map(
      all((await xml(`${folder}/_rels/${file}.rels`)) ?? new Document(), 'Relationship').map(
        (node) => [attribute(node, 'Id'), attribute(node, 'Target') ?? ''],
      ),
    );

  const book = await xml('xl/workbook.xml');
  if (!book) throw new Error('xl/workbook.xml');
  const files = await targets('xl', 'workbook.xml');
  const shared = all((await xml('xl/sharedStrings.xml')) ?? new Document(), 'si').map(textOf);
  const styles = stylesOf(await xml('xl/styles.xml'));
  const from1904 = all(book, 'workbookPr').some((node) =>
    ['1', 'true'].includes(attribute(node, 'date1904') ?? ''),
  );

  const sheets: Sheet[] = [];
  for (const node of all(book, 'sheet')) {
    if ((attribute(node, 'state') ?? 'visible') !== 'visible') continue;
    const target = files.get(relation(node));
    if (!target) continue;
    const path = pathFrom('xl', target);
    const page = await xml(path);
    if (!page) continue;
    const at = path.lastIndexOf('/');
    const links = await linksOf(page, () => targets(path.slice(0, at), path.slice(at + 1)));
    const rows: Sheet['rows'] = [];
    let row = -1;
    let cut = false;
    for (const line of all(page, 'row')) {
      row = Number(attribute(line, 'r') ?? row + 2) - 1;
      if (row >= MAX_ROWS) {
        cut = true;
        break;
      }
      const cells: (Cell | undefined)[] = (rows[row] = []);
      let column = -1;
      for (const cell of all(line, 'c')) {
        const reference = attribute(cell, 'r');
        column = reference ? columnOf(reference) : column + 1;
        if (column >= MAX_COLUMNS) {
          cut = true;
          break;
        }
        const style = styles[Number(attribute(cell, 's') ?? 0)];
        const type = attribute(cell, 't') ?? 'n';
        const raw = all(cell, 'v')[0]?.textContent ?? '';
        const number = type === 'n' && raw !== '' && Number.isFinite(Number(raw));
        const text = number
          ? numberText(Number(raw), style?.format ?? 'general', locale, from1904)
          : type === 's'
            ? (shared[Number(raw)] ?? '')
            : type === 'inlineStr'
              ? textOf(cell)
              : raw;
        if (text)
          cells[column] = {
            text,
            // Un lien posé dans Excel, ou une adresse écrite telle quelle
            url: safeUrl((reference && links.get(reference)) || text),
            bold: style?.bold ?? false,
            number,
          };
      }
    }
    // Une ligne vide au milieu compte ; à la fin, non
    while (rows.length && !rows.at(-1)?.some(Boolean)) rows.pop();
    sheets.push({
      name: attribute(node, 'name') ?? '',
      rows: Array.from(rows, (cells) => Array.from(cells ?? [])),
      cut,
    });
  }
  return sheets;
}

function stylesOf(sheet: Document | null): { format: CellFormat; bold: boolean }[] {
  if (!sheet) return [];
  const codes = new Map(
    all(sheet, 'numFmt').map((node) => [
      Number(attribute(node, 'numFmtId')),
      attribute(node, 'formatCode') ?? '',
    ]),
  );
  const fonts = all(sheet, 'fonts')[0];
  const bold = (fonts ? all(fonts, 'font') : []).map((font) =>
    all(font, 'b').some((node) => !['0', 'false'].includes(attribute(node, 'val') ?? '1')),
  );
  const formats = all(sheet, 'cellXfs')[0];
  return (formats ? all(formats, 'xf') : []).map((node) => {
    const id = Number(attribute(node, 'numFmtId') ?? 0);
    return {
      format: formatOf(id, codes.get(id)),
      bold: bold[Number(attribute(node, 'fontId') ?? 0)] ?? false,
    };
  });
}

async function linksOf(
  page: Document,
  targets: () => Promise<Map<string | null, string>>,
): Promise<Map<string, string>> {
  const nodes = all(page, 'hyperlink');
  if (!nodes.length) return new Map();
  const urls = await targets();
  return new Map(
    nodes.map((node) => [
      attribute(node, 'ref')?.split(':')[0] ?? '',
      urls.get(relation(node)) ?? '',
    ]),
  );
}

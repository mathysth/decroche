/** Le début d'un fichier en petit, comme sur la vignette d'un dossier. Gardé tant que l'onglet est ouvert. */
import { currentLocale } from '../../../shared/i18n';
import { openPdf } from './pdf';
import { imageType, kindByName } from './preview';
import { readWorkbook } from './workbook';

export type Thumb =
  | { kind: 'image'; url: string }
  | { kind: 'sheet'; rows: { text: string; bold: boolean }[][] }
  | { kind: 'text'; text: string };

/** Au-delà, une vignette ne vaut pas ce qu'elle fait télécharger */
const MAX_BYTES = 12 * 1024 * 1024;
const WIDTH = 560;
const ROWS = 9;
export const COLUMNS = 4;

export const hasThumb = ({ name, size }: { name: string; size: number }): boolean =>
  size <= MAX_BYTES && kindByName(name) !== null;

function picture(canvas: HTMLCanvasElement): Promise<string> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(URL.createObjectURL(blob)) : reject(new Error('canvas'))),
      'image/webp',
      0.85,
    ),
  );
}

async function firstPage(bytes: Uint8Array): Promise<string> {
  const task = await openPdf(bytes);
  try {
    const page = await (await task.promise).getPage(1);
    const viewport = page.getViewport({ scale: WIDTH / page.getViewport({ scale: 1 }).width });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    await page.render({ canvas, viewport }).promise;
    return await picture(canvas);
  } finally {
    void task.destroy();
  }
}

async function smaller(bytes: Uint8Array<ArrayBuffer>, type: string): Promise<string> {
  const image = await createImageBitmap(new Blob([bytes], { type }));
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(WIDTH, image.width);
  canvas.height = Math.max(1, Math.round((image.height * canvas.width) / image.width));
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return picture(canvas);
}

async function read(name: string, url: string): Promise<Thumb | null> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(String(response.status));
  const bytes = new Uint8Array(await response.arrayBuffer());
  const kind = kindByName(name);
  if (kind === 'pdf') return { kind: 'image', url: await firstPage(bytes) };
  if (kind === 'image') {
    const type = imageType(bytes);
    return type ? { kind: 'image', url: await smaller(bytes, type) } : null;
  }
  if (kind === 'sheet') {
    const rows = (await readWorkbook(bytes, currentLocale()))[0]?.rows ?? [];
    return {
      kind: 'sheet',
      rows: rows.slice(0, ROWS).map((cells) =>
        Array.from({ length: Math.min(COLUMNS, cells.length || 1) }, (_, at) => ({
          text: cells[at]?.text ?? '',
          bold: cells[at]?.bold ?? false,
        })),
      ),
    };
  }
  return { kind: 'text', text: new TextDecoder().decode(bytes.subarray(0, 1200)) };
}

/** Deux à la fois : un dossier plein ne bloque ni la page ni la connexion */
let running = 0;
const waiting: (() => void)[] = [];
async function turn<T>(work: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>((resolve) => waiting.push(resolve));
  running += 1;
  try {
    return await work();
  } finally {
    running -= 1;
    waiting.shift()?.();
  }
}

/** Le contenu d'une adresse ne change jamais : lu une fois. Null : rien à montrer, l'icône suffit. */
const known = new Map<string, Promise<Thumb | null>>();
export function thumbOf(name: string, url: string): Promise<Thumb | null> {
  let thumb = known.get(url);
  if (!thumb) {
    thumb = turn(() => read(name, url)).catch(() => {
      // Le réseau a pu manquer : on réessaiera à la prochaine ouverture
      known.delete(url);
      return null;
    });
    known.set(url, thumb);
  }
  return thumb;
}

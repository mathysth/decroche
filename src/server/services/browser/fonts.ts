/** Brand fonts slipped into printed or filmed pages: they display with no network */
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

let fontCssCache: string | null = null;

/** Figtree and Newsreader as data: URIs; empty if not found (system fonts) */
export async function brandFontCss(): Promise<string> {
  if (fontCssCache !== null) return fontCssCache;
  const fonts: [family: string, file: string, weights: string][] = [
    [
      'Figtree Variable',
      '@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2',
      '300 900',
    ],
    [
      'Newsreader Variable',
      '@fontsource-variable/newsreader/files/newsreader-latin-opsz-normal.woff2',
      '200 800',
    ],
  ];
  const rules: string[] = [];
  try {
    const require = createRequire(import.meta.url);
    for (const [family, file, weights] of fonts) {
      const data = await readFile(require.resolve(file));
      rules.push(
        `@font-face { font-family: '${family}'; font-style: normal; font-weight: ${weights}; src: url(data:font/woff2;base64,${data.toString('base64')}) format('woff2'); }`,
      );
    }
  } catch {
    // Fonts not installed: the system ones
  }
  fontCssCache = rules.join('\n');
  return fontCssCache;
}

/**
 * Lancement de Chromium headless : PDF des devis et des contrats, images des modules. Aucun téléchargement automatique : on essaie, dans l'ordre,
 * CHROMIUM_PATH, le Chromium attendu par playwright-core, un autre Chromium déjà présent dans le cache de Playwright
 * (version voisine), puis le Google Chrome installé. Sinon, BrowserMissingError explique comment l'installer.
 */
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { chromium, type Browser } from 'playwright-core';

import { config } from '../../config.js';

export { brandFontCss } from './fonts.js';

export const BROWSER_INSTALL_COMMAND = 'pnpm exec playwright-core install --only-shell chromium';

export class BrowserMissingError extends Error {
  constructor() {
    super(
      `Chromium n'est pas installé. Lance une fois « ${BROWSER_INSTALL_COMMAND} » à la racine du dépôt (environ 100 Mo), ou indique un Chrome existant dans CHROMIUM_PATH (.env), puis redémarre le serveur.`,
    );
    this.name = 'BrowserMissingError';
  }
}

function playwrightCacheDir(): string {
  if (process.env.PLAYWRIGHT_BROWSERS_PATH) return process.env.PLAYWRIGHT_BROWSERS_PATH;
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Caches', 'ms-playwright');
  if (process.platform === 'win32')
    return join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'), 'ms-playwright');
  return join(homedir(), '.cache', 'ms-playwright');
}

/** Exécutables possibles dans un dossier du cache Playwright (headless shell d'abord : plus léger) */
function executablesIn(dir: string, name: string): string[] {
  const shell = name.startsWith('chromium_headless_shell-');
  const candidates = shell
    ? [
        'chrome-headless-shell-mac-arm64/chrome-headless-shell',
        'chrome-headless-shell-mac-x64/chrome-headless-shell',
        'chrome-headless-shell-linux64/chrome-headless-shell',
        'chrome-headless-shell-linux-arm64/chrome-headless-shell',
        'chrome-headless-shell-win64/chrome-headless-shell.exe',
      ]
    : [
        'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
        'chrome-mac/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
        'chrome-mac/Chromium.app/Contents/MacOS/Chromium',
        'chrome-linux64/chrome',
        'chrome-linux/chrome',
        'chrome-win64/chrome.exe',
        'chrome-win/chrome.exe',
      ];
  return candidates.map((file) => join(dir, name, file)).filter((file) => existsSync(file));
}

/** Chromium déjà téléchargés par une autre installation de Playwright, du plus récent au plus ancien */
export function cachedChromiums(): string[] {
  const dir = playwrightCacheDir();
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  const revision = (name: string) => Number(name.split('-').pop()) || 0;
  return names
    .filter((name) => /^chromium_headless_shell-\d+$/.test(name) || /^chromium-\d+$/.test(name))
    .filter((name) => existsSync(join(dir, name, 'INSTALLATION_COMPLETE')))
    .sort((a, b) => {
      const byRevision = revision(b) - revision(a);
      if (byRevision !== 0) return byRevision;
      return a.startsWith('chromium_headless_shell') ? -1 : 1;
    })
    .flatMap((name) => executablesIn(dir, name));
}

function isMissingExecutable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /Executable doesn't exist|executable doesn't exist|Failed to launch|ENOENT|is not found at|Chromium distribution .* is not found/i.test(
    message,
  );
}

const LAUNCH_ARGS = [
  '--disable-gpu',
  '--hide-scrollbars',
  '--mute-audio',
  '--font-render-hinting=none',
];

export async function launchBrowser(): Promise<Browser> {
  const attempts: (() => Promise<Browser>)[] = [];
  if (config.chromiumPath) {
    const executablePath = config.chromiumPath;
    attempts.push(() => chromium.launch({ executablePath, headless: true, args: LAUNCH_ARGS }));
  }
  attempts.push(() => chromium.launch({ headless: true, args: LAUNCH_ARGS }));
  for (const executablePath of cachedChromiums()) {
    attempts.push(() => chromium.launch({ executablePath, headless: true, args: LAUNCH_ARGS }));
  }
  attempts.push(() => chromium.launch({ channel: 'chrome', headless: true, args: LAUNCH_ARGS }));

  let lastError: unknown = null;
  for (const attempt of attempts) {
    try {
      return await attempt();
    } catch (error) {
      lastError = error;
      if (!isMissingExecutable(error)) throw error;
    }
  }
  console.warn('[decroche] aucun Chromium utilisable :', lastError);
  throw new BrowserMissingError();
}

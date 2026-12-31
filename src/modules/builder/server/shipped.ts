/**
 * Nos propres modules, dans le même format que ceux des gens : un dossier de `modules/`, avec son module.json, ses pages et
 * son server.js. Rien ne leur est réservé. Ils s'installent tout seuls et suivent les mises à jour de Décroche, sauf si
 * quelqu'un les a changés : sa version reste, et l'originale est à un clic.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';

import { PACKAGE_ROOT } from '../../../sdk/server.js';

import { isFilePath, type AppFiles } from '../shared/app.js';
import { compile } from './compile.js';
import { readWiring } from './runtime.js';
import {
  builtVersion,
  findApp,
  insertApp,
  publish,
  replaceBuilt,
  saveFiles,
  saveGrant,
  saveShippedHash,
  versionFiles,
  type Built,
} from './store.js';

interface Shipped {
  id: string;
  files: AppFiles;
  hash: string;
  built: Built;
}

export const FOLDER = join(PACKAGE_ROOT, 'modules');

export function readFolder(folder: string): AppFiles {
  const files: AppFiles = {};
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const full = join(entry.parentPath, entry.name);
    const path = full
      .slice(folder.length + 1)
      .split(sep)
      .join('/');
    // Un test ou une note à côté ne fait pas partie du module
    if (isFilePath(path) && !/\.spec\.[jt]s$/.test(path)) files[path] = readFileSync(full, 'utf8');
  }
  return Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** L'ordre des fichiers n'y change rien */
const hashOf = (files: AppFiles): string =>
  createHash('sha256')
    .update(JSON.stringify(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1))))
    .digest('hex')
    .slice(0, 32);

async function prepare(id: string): Promise<Shipped> {
  const files = readFolder(join(FOLDER, id));
  const { manifest, code, server, errors } = await compile(files);
  const [first] = errors;
  if (first || !manifest || !code)
    throw new Error(first ? `${first.file}, ligne ${first.line} : ${first.message}` : 'illisible');
  const wiring = server ? await readWiring(server) : null;
  return { id, files, hash: hashOf(files), built: { manifest, code, server, wiring } };
}

/** Préparés au chargement, avant que la base s'ouvre : les installer ensuite se fait d'un trait */
const shipped = new Map<string, Shipped>();
const names = existsSync(FOLDER)
  ? readdirSync(FOLDER, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map(({ name }) => name)
      .sort()
  : [];
for (const id of names)
  try {
    shipped.set(id, await prepare(id));
  } catch (error) {
    // Un module illisible n'empêche pas l'application de démarrer
    console.error(`[decroche] Module « ${id} »`, error);
  }

/** Livré avec Décroche ; un module de l'équipe qui avait déjà ce nom reste le sien */
export const isShipped = (id: string): boolean => shipped.has(id) && !!findApp(id)?.shippedHash;
export const shippedFiles = (id: string): AppFiles | null =>
  isShipped(id) ? shipped.get(id)!.files : null;
/** Celui qui tourne est exactement le nôtre */
export const isOriginal = (id: string): boolean => {
  const live = isShipped(id) ? findApp(id)!.liveVersion : null;
  return live !== null && hashOf(versionFiles(id, live)) === shipped.get(id)!.hash;
};
export const shippedIds = (): ReadonlySet<string> => new Set([...shipped.keys()].filter(isShipped));

/** Installe ceux qui manquent et met à jour ceux que personne n'a changés */
export function syncShipped(): void {
  for (const { id, files, hash, built } of shipped.values()) {
    if (!findApp(id)) insertApp(id, files);
    const app = findApp(id)!;
    const install = () => {
      const { permissions, hosts, reads } = built.manifest;
      saveGrant(id, { permissions, hosts, reads });
      publish(id, files, built, 'Décroche');
      saveShippedHash(id, hash);
    };
    if (app.liveVersion === null) {
      // Vide : ses données sont arrivées avant lui (migrations.ts). Sinon, c'est le brouillon de quelqu'un.
      if (!Object.keys(app.files).length) saveFiles(id, files, app.revision);
      else if (hashOf(app.files) !== hash) continue;
      install();
      continue;
    }
    if (!app.shippedHash) continue;
    const live = versionFiles(id, app.liveVersion);
    const liveHash = hashOf(live);
    if (liveHash === hash) {
      if (app.shippedHash !== hash) saveShippedHash(id, hash);
      // Mêmes fichiers, mais Décroche les prépare autrement qu'avant
      if (JSON.stringify(builtVersion(id, app.liveVersion)) !== JSON.stringify(built))
        replaceBuilt(id, app.liveVersion, built);
      continue;
    }
    if (liveHash !== app.shippedHash) continue;
    // Un brouillon commencé reste ouvert, par-dessus la nouvelle version
    if (hashOf(app.files) === liveHash) saveFiles(id, files, app.revision);
    install();
  }
}

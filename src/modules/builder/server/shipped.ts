/**
 * Our own modules, in the same format as people's: a folder in `modules/`, with its module.json, pages and server.js.
 * Nothing is reserved for them. They install themselves and follow Décroche updates, unless someone has changed them:
 * their version stays, and the original is one click away.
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
    // A test or a note alongside is not part of the module
    if (isFilePath(path) && !/\.spec\.[jt]s$/.test(path)) files[path] = readFileSync(full, 'utf8');
  }
  return Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** The order of the files changes nothing */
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

/** Prepared at load time, before the database opens: installing them afterwards is done in one go */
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
    // An unreadable module does not stop the application from starting
    console.error(`[decroche] Module « ${id} »`, error);
  }

/** Shipped with Décroche; a team module that already had that name remains theirs */
export const isShipped = (id: string): boolean => shipped.has(id) && !!findApp(id)?.shippedHash;
export const shippedFiles = (id: string): AppFiles | null =>
  isShipped(id) ? shipped.get(id)!.files : null;
/** The one running is exactly ours */
export const isOriginal = (id: string): boolean => {
  const live = isShipped(id) ? findApp(id)!.liveVersion : null;
  return live !== null && hashOf(versionFiles(id, live)) === shipped.get(id)!.hash;
};
export const shippedIds = (): ReadonlySet<string> => new Set([...shipped.keys()].filter(isShipped));

/** Installs the missing ones and updates those nobody has changed */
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
      // Empty: its data arrived before it (migrations.ts). Otherwise, it is someone's draft.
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
      // Same files, but Décroche prepares them differently than before
      if (JSON.stringify(builtVersion(id, app.liveVersion)) !== JSON.stringify(built))
        replaceBuilt(id, app.liveVersion, built);
      continue;
    }
    if (liveHash !== app.shippedHash) continue;
    // A started draft stays open, on top of the new version
    if (hashOf(app.files) === liveHash) saveFiles(id, files, app.revision);
    install();
  }
}

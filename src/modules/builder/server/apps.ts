/** Créer, modifier, mettre en ligne : ce que fait l'éditeur, à la main ou par l'IA */
import {
  AppError,
  ConflictError,
  countFiles,
  eraseFilesOfModule,
  forgetModule,
  isModuleActive,
  isModuleIdFree,
  setModuleEnabled,
  simplifyText,
} from '../../../sdk/server.js';

import {
  isEmptyGrant,
  isFilePath,
  missingGrant,
  NOTHING,
  type AppDraft,
  type AppFiles,
  type AppSummary,
  type CodeError,
  type ShippedState,
} from '../shared/app.js';
import { compile, filesProblem, type Compiled } from './compile.js';
import { refreshApps, type Runnable } from './engine.js';
import { MANIFEST_FILE, readManifest } from './manifest-schema.js';
import { countAll } from './records.js';
import { readWiring, type Wiring } from './runtime.js';
import { isShipped, shippedFiles } from './shipped.js';
import {
  findApp,
  getApp,
  insertApp,
  listApps,
  publish,
  removeApp,
  saveFiles,
  saveGrant,
  secretNames,
  versionFiles,
  type AppRow,
} from './store.js';

const log = (text: string) => console.log(`[decroche] ${text}`);

/** Le dernier brouillon compilé de chaque module : l'aperçu, l'éditeur et l'IA le relisent sans le refaire */
const compiled = new Map<string, { revision: number; result: Promise<Compiled> }>();
export function compiledDraft({ id, revision, files }: AppRow): Promise<Compiled> {
  const known = compiled.get(id);
  if (known?.revision === revision) return known.result;
  const result = compile(files);
  compiled.set(id, { revision, result });
  return result;
}

/** Ce que server.js branche ; une erreur au chargement se dit comme une erreur de code */
async function wiringOf({
  manifest,
  server,
  errors,
}: Compiled): Promise<{ wiring: Wiring | null; errors: CodeError[] }> {
  const absent = (wiring: Wiring | null): CodeError[] =>
    (manifest?.assistant ?? [])
      .filter(({ action }) => !wiring?.action.includes(action))
      .map(({ action }) => ({
        file: MANIFEST_FILE,
        line: null,
        message: `assistant : server.js n’a pas d’action « ${action} ».`,
      }));
  if (!server) return { wiring: null, errors: errors.length ? [] : absent(null) };
  try {
    const wiring = await readWiring(server);
    return { wiring, errors: absent(wiring) };
  } catch (error) {
    return {
      wiring: null,
      errors: [
        {
          file: 'server.js',
          line: null,
          message: error instanceof Error ? error.message : String(error),
        },
      ],
    };
  }
}

const same = (a: AppFiles, b: AppFiles) =>
  Object.keys(a).length === Object.keys(b).length &&
  Object.entries(a).every(([path, text]) => b[path] === text);
const isChanged = ({ id, files, liveVersion }: AppRow) =>
  liveVersion !== null && !same(files, versionFiles(id, liveVersion));

/** Ce qui tourne est-il encore le nôtre ? */
function shippedState({ id, liveVersion }: AppRow): ShippedState | null {
  const files = shippedFiles(id);
  if (!files || liveVersion === null) return null;
  return same(files, versionFiles(id, liveVersion)) ? 'original' : 'changed';
}

export async function readDraft(id: string): Promise<AppDraft> {
  const app = getApp(id);
  const draft = await compiledDraft(app);
  const { manifest, code, errors } = draft;
  const { errors: wiringErrors } = await wiringOf(draft);
  const known = secretNames(id);
  return {
    id,
    files: app.files,
    revision: app.revision,
    manifest,
    code: wiringErrors.length ? null : code,
    errors: [...errors, ...wiringErrors],
    missing: manifest ? missingGrant(manifest, app.granted) : NOTHING,
    secrets: (manifest?.secrets ?? []).map((secret) => ({
      ...secret,
      set: known.has(secret.name),
    })),
    version: app.liveVersion,
    enabled: isModuleActive(id),
    changed: isChanged(app),
    shipped: shippedState(app),
  };
}

/** Pour lancer le brouillon : ses propres droits, jamais ceux de la version en ligne */
export async function draftCode(id: string): Promise<Runnable> {
  const app = getApp(id);
  const { manifest, server, code } = await compiledDraft(app);
  if (!manifest) throw new AppError('module.json n’est pas valable.');
  return { id, manifest, server, granted: app.granted, draft: true, texts: code?.texts };
}

export function checkFiles(files: AppFiles): AppFiles {
  const wrong = Object.keys(files).find((path) => !isFilePath(path));
  if (wrong !== undefined) throw new AppError(`« ${wrong} » n’est pas un nom de fichier valable.`);
  const problem = filesProblem(files);
  if (problem) throw new AppError(problem);
  return files;
}

export function writeDraft(id: string, files: AppFiles, revision: number): number {
  return saveFiles(id, checkFiles(files), revision);
}

/** « Suivi des chantiers » → « suivi-des-chantiers », puis « -2 » s'il est pris */
export function freeId(name: string): string {
  const base =
    simplifyText(name)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^[^a-z]+|-+$/g, '')
      .slice(0, 32)
      .replace(/-+$/, '') || 'module';
  for (let n = 1; ; n += 1) {
    const id = n === 1 ? base : `${base}-${n}`;
    if (id.length > 1 && isModuleIdFree(id) && !findApp(id)) return id;
  }
}

export async function createApp(name: string, files: AppFiles): Promise<AppDraft> {
  const id = freeId(name);
  insertApp(id, checkFiles(files));
  return readDraft(id);
}

export async function publishApp(
  id: string,
  { revision, note, accept }: { revision: number; note: string; accept: boolean },
): Promise<AppDraft> {
  const app = getApp(id);
  if (app.revision !== revision)
    throw new ConflictError(
      'Ce module a changé entre-temps. Recharge la page pour repartir de la dernière version.',
    );
  const draft = await compiledDraft(app);
  const { manifest, code, server, errors } = draft;
  const { wiring, errors: wiringErrors } = await wiringOf(draft);
  const [first] = [...errors, ...wiringErrors];
  if (first || !manifest || !code)
    throw new AppError(
      `Il reste une erreur${first ? ` dans ${first.file} : ${first.message}` : ''}`,
      409,
    );
  const { pages, client, found, sale, trade } = manifest;
  if (!pages.length && !client && !found && !sale && !trade && !server)
    throw new AppError('Ce module n’a encore ni page, ni bloc, ni travail à faire.', 409);
  if (!isEmptyGrant(missingGrant(manifest, app.granted))) {
    if (!accept) throw new AppError('Accepte d’abord ce que ce module demande.', 409);
    acceptGrant(id);
  }
  const isFirst = app.liveVersion === null;
  publish(id, app.files, { manifest, code, server, wiring }, note);
  refreshApps();
  if (isFirst) setModuleEnabled(id, true, log);
  return readDraft(id);
}

/** Accepte ce que demande le brouillon, et oublie ce qu'il ne demande plus nulle part */
export function acceptGrant(id: string): void {
  const app = getApp(id);
  const { manifest } = readManifest(app.files);
  if (!manifest) throw new AppError('module.json n’est pas valable.');
  const live = app.liveVersion === null ? null : readManifest(versionFiles(id, app.liveVersion));
  const union = <T>(wanted: readonly T[], before: readonly T[], still: readonly T[] = []) => [
    ...new Set([...wanted, ...before.filter((item) => still.includes(item))]),
  ];
  saveGrant(id, {
    permissions: union(manifest.permissions, app.granted.permissions, live?.manifest?.permissions),
    hosts: union(manifest.hosts, app.granted.hosts, live?.manifest?.hosts),
    reads: union(manifest.reads, app.granted.reads, live?.manifest?.reads),
  });
  refreshApps();
}

export async function deleteApp(id: string): Promise<void> {
  if (isShipped(id))
    throw new ConflictError('Ce module est livré avec Décroche : éteins-le plutôt.');
  // D'abord : si le stockage ne répond pas, le module reste et on peut réessayer
  await eraseFilesOfModule(getApp(id).id);
  removeApp(id);
  forgetModule(id);
  compiled.delete(id);
  refreshApps();
}

export const summaries = (): AppSummary[] =>
  listApps().map((app) => {
    const { manifest } = readManifest(app.files);
    return {
      id: app.id,
      name: manifest?.name ?? app.id,
      description: manifest?.description ?? '',
      icon: manifest?.icon ?? 'grid',
      version: app.liveVersion,
      enabled: isModuleActive(app.id),
      changed: isChanged(app),
      records: countAll(app.id),
      storedFiles: countFiles(app.id),
      shipped: shippedState(app),
    };
  });

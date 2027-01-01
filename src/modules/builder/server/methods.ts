/** Ce que le core ajoute pour un module écrit dans l'application : ses données, ses réglages, le réseau, les autres modules */
import {
  AppError,
  assertLeadAccess,
  type CoreCaller,
  type CoreMethod,
  auditedSale,
  CORE_METHODS,
  callMethod,
  currentUser,
  defineMethod,
  emit,
  fetchPublicJson,
  MAX_LIST,
  moduleSettings,
  salesScope,
  service,
  z,
} from '../../../sdk/server.js';

import type { AppManifest, AppWho } from '../shared/app.js';
import { CollectionName } from './manifest-schema.js';
import {
  countRecords,
  createRecords,
  getRecord,
  listRecords,
  removeRecord,
  saleOf,
  updateRecord,
} from './records.js';
import { readSecret } from './store.js';

export interface AppCaller extends CoreCaller {
  manifest: AppManifest;
  /** Sites acceptés */
  hosts: readonly string[];
  /** Lire les données d'un autre module : demandé, et accepté par un administrateur */
  canRead: (module: string) => boolean;
  /** Null : cet autre module est éteint, ou pas pour cette personne */
  manifestOf: (module: string) => AppManifest | null;
  /** Lance une action de son `server.js` */
  runAction: (name: string, input: unknown) => Promise<unknown>;
  /** La même, sans l'attendre */
  startAction: (name: string, input: unknown) => void;
  /**
   * L'appel vient de son `server.js`, pas d'une page. Une page est ouverte par tout le monde, et son appel se réécrit dans le
   * navigateur : une clé ne sert qu'à ce que le module a prévu.
   */
  fromServer: boolean;
  /** Dans l'éditeur, avant toute mise en ligne */
  draft: boolean;
}

export const PAGE_SECRET =
  'Une clé ne s’utilise que dans server.js : fais-en une action, et appelle-la avec core.server.run.';

const Collection = CollectionName.describe('nom libre, créé au premier ajout : « visites »');
const Id = z.number().int().positive();
const From = z
  .string()
  .max(40)
  .optional()
  .describe('un autre module, « expenses », à déclarer dans reads ; sans lui, celui-ci');

/** De quel module on lit les données. Le sien, ou un autre, avec l'accord d'un administrateur et les droits de la personne. */
function sourceOf(module: string | undefined, collection: string, caller: AppCaller): string {
  if (module === undefined || module === caller.moduleId) {
    assertMay('read', collection, caller);
    return caller.moduleId;
  }
  if (!caller.manifest.reads.includes(module))
    throw new AppError(`Ajoute « ${module} » à reads dans module.json pour lire ses données.`, 403);
  if (!caller.canRead(module))
    throw new AppError(`Accepte d’abord que ce module lise les données de « ${module} ».`, 403);
  const manifest = caller.manifestOf(module);
  if (!manifest)
    throw new AppError(`Le module « ${module} » est éteint, ou tu n’y as pas accès.`, 404);
  if (manifest.collections[collection]?.read && salesScope() !== null)
    throw new AppError(ADMIN, 403);
  return module;
}
const ADMIN = 'Seul un administrateur peut faire ça.';
/** `collections` de module.json : ce qu'une page ne fait pas à la place d'un autre. `server.js` vérifie lui-même. */
function assertMay(
  what: 'read' | 'create' | 'update' | 'remove',
  collection: string,
  { manifest, moduleId, fromServer }: AppCaller,
  id?: number,
): void {
  const who: AppWho | undefined = manifest.collections[collection]?.[what];
  const user = currentUser();
  if (!who || fromServer) return;
  if (who === 'server') throw new AppError('Seul server.js peut faire ça.', 403);
  if (!user || user.role === 'admin') return;
  if (who === 'author' && getRecord(moduleId, collection, id!).createdBy?.id === user.id) return;
  throw new AppError(
    who === 'admin'
      ? ADMIN
      : 'Seule la personne qui l’a ajouté peut faire ça, ou un administrateur.',
    403,
  );
}
/** Avec `log`, ce qui change dans ses données s'inscrit au journal des ventes, ou rien ne change */
function logged<T>(
  { moduleId, manifest, can }: AppCaller,
  log: string | undefined,
  saleId: unknown,
  run: () => T,
): T {
  if (log === undefined) return run();
  if (!manifest.sale?.journal?.actions[log])
    throw new AppError(`Déclare « ${log} » dans sale.journal.actions de module.json.`);
  if (!can('sales:write'))
    throw new AppError('Ajoute « sales:write » à permissions pour écrire au journal.', 403);
  if (typeof saleId !== 'number')
    throw new AppError('Seule une donnée qui a un saleId s’inscrit au journal des ventes.');
  return auditedSale(`${moduleId}.${log}`, saleId, run);
}
const Log = z
  .string()
  .max(40)
  .optional()
  .describe('l’inscrit au journal des ventes : un nom de sale.journal.actions');
const Data = z.record(z.string().max(80), z.unknown());
const Scalar = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const Where = z
  .record(z.string().max(80), Scalar)
  .optional()
  .describe('valeurs exactes : { step: "todo" }');
const RECORD =
  '{ id: number; clientId: number | null; createdAt: string; updatedAt: string; createdBy: { id: number; name: string } | null; …tes champs }';

const OWN: readonly CoreMethod<AppCaller>[] = [
  defineMethod({
    name: 'data.list',
    about:
      'Les données gardées par ce module. Un champ clientId les attache à un client : un commercial ne voit alors que celles de ses clients. Avec module, celles d’un autre module, en lecture seule.',
    permission: null,
    input: z.object({
      collection: Collection,
      module: From,
      clientId: Id.optional(),
      where: Where,
      sort: z.string().max(80).optional().describe('un de tes champs, ou createdAt, updatedAt'),
      desc: z.boolean().default(false),
      limit: z.number().int().min(1).max(MAX_LIST).default(1000),
      offset: z.number().int().min(0).default(0),
    }),
    returns: `(${RECORD})[]`,
    run: ({ module, ...listing }, caller: AppCaller) =>
      listRecords(sourceOf(module, listing.collection, caller), listing),
  }),
  defineMethod({
    name: 'data.count',
    about: 'Combien de données.',
    permission: null,
    input: z.object({
      collection: Collection,
      module: From,
      clientId: Id.optional(),
      where: Where,
    }),
    returns: 'number',
    run: ({ module, ...listing }, caller: AppCaller) =>
      countRecords(sourceOf(module, listing.collection, caller), listing),
  }),
  defineMethod({
    name: 'data.get',
    about: 'Une donnée.',
    permission: null,
    input: z.object({ collection: Collection, module: From, id: Id }),
    returns: RECORD,
    run: ({ module, collection, id }, caller: AppCaller) =>
      getRecord(sourceOf(module, collection, caller), collection, id),
  }),
  defineMethod({
    name: 'data.create',
    about:
      'Garde une donnée : n’importe quel objet JSON. Un champ saleId l’attache à une vente : elle s’efface avec elle.',
    permission: null,
    input: z.object({ collection: Collection, data: Data, log: Log }),
    returns: RECORD,
    run: ({ collection, data, log }, caller: AppCaller) => {
      assertMay('create', collection, caller);
      return logged(
        caller,
        log,
        data.saleId,
        () => createRecords(caller.moduleId, collection, [data])[0],
      );
    },
  }),
  defineMethod({
    name: 'data.createMany',
    about: 'En garde plusieurs d’un coup, toutes ou aucune.',
    permission: null,
    input: z.object({ collection: Collection, items: z.array(Data).min(1).max(2000) }),
    returns: `(${RECORD})[]`,
    run: ({ collection, items }, caller: AppCaller) => {
      assertMay('create', collection, caller);
      return createRecords(caller.moduleId, collection, items);
    },
  }),
  defineMethod({
    name: 'data.update',
    about: 'Change des champs ; les autres restent.',
    permission: null,
    input: z.object({
      collection: Collection,
      id: Id,
      data: Data,
      since: z
        .string()
        .max(40)
        .optional()
        .describe('son updatedAt, tel que tu l’as lu : refusé si elle a changé depuis'),
      log: Log,
    }),
    returns: RECORD,
    run: ({ collection, id, data, since, log }, caller: AppCaller) => {
      assertMay('update', collection, caller, id);
      const saleId = log && saleOf(caller.moduleId, collection, id);
      return logged(caller, log, saleId, () =>
        updateRecord(caller.moduleId, collection, id, data, since),
      );
    },
  }),
  defineMethod({
    name: 'data.remove',
    about: 'Efface une donnée pour de bon.',
    permission: null,
    input: z.object({ collection: Collection, id: Id }),
    returns: 'void',
    run: ({ collection, id }, caller: AppCaller) => {
      assertMay('remove', collection, caller, id);
      removeRecord(caller.moduleId, collection, id);
    },
  }),
  defineMethod({
    name: 'settings.get',
    about:
      'Les réglages déclarés dans module.json, avec leur valeur. Changés dans Réglages → Modules.',
    permission: null,
    input: z.object({}),
    returns: 'Record<string, string | number | boolean>',
    run: (_input, { moduleId, manifest, draft }: AppCaller) => ({
      ...Object.fromEntries(manifest.settings.map((field) => [field.key, field.default ?? ''])),
      ...(draft ? {} : moduleSettings<Record<string, unknown>>(moduleId)),
    }),
  }),
  defineMethod({
    name: 'http.json',
    about:
      'Parle à un autre service en JSON. Son site doit être dans `hosts`. Une clé se déclare dans `secrets` et s’écrit {{NOM}} dans un en-tête ou l’adresse, seulement dans server.js : une page passe par une `action`, qui vérifie ce qu’elle reçoit.',
    permission: null,
    input: z.object({
      url: z.string().max(2000).describe('https://…'),
      method: z.enum(['GET', 'POST']).default('GET'),
      headers: z.record(z.string().max(80), z.string().max(1000)).optional(),
      body: z.unknown().optional().describe('envoyé en JSON'),
    }),
    returns: 'any',
    run: async ({ url, method, headers = {}, body }, caller: AppCaller) => {
      const filled = (text: string) =>
        text.replace(/\{\{([A-Z][A-Z0-9_]*)\}\}/g, (_, name: string) => {
          if (!caller.fromServer) throw new AppError(PAGE_SECRET, 403);
          if (!caller.manifest.secrets.some((known) => known.name === name))
            throw new AppError(`Le secret ${name} n’est pas déclaré dans module.json.`);
          const value = readSecret(caller.moduleId, name);
          if (!value) throw new AppError(`Donne d’abord le secret ${name} de ce module.`, 409);
          return value;
        });
      // Le site se lit avant de poser une clé : elle ne choisit jamais où elle va
      let host: string;
      try {
        const target = new URL(url);
        host = target.hostname.toLowerCase();
        if (target.protocol !== 'https:') throw new Error();
      } catch {
        throw new AppError('core.http.json : l’adresse doit commencer par https://');
      }
      if (!caller.manifest.hosts.includes(host))
        throw new AppError(`Ajoute « ${host} » à hosts dans module.json pour lui parler.`, 403);
      if (!caller.hosts.includes(host))
        throw new AppError(`Accepte d’abord que ce module parle à « ${host} ».`, 403);
      const address = filled(url);
      if (new URL(address).hostname.toLowerCase() !== host)
        throw new AppError('Un secret ne se met pas dans le nom du site.', 403);
      const sent = Object.fromEntries(
        Object.entries(headers).map(([key, value]) => [key, filled(value)]),
      );
      return fetchPublicJson(address, {
        method,
        headers: sent,
        ...(body !== undefined && { body: JSON.stringify(body) }),
        // Une redirection vers un site non accepté emmènerait les données ailleurs
        secret: true,
        timeoutMs: 20_000,
      });
    },
  }),
  defineMethod({
    name: 'events.emit',
    about: 'Prévient les autres modules. L’événement est déclaré dans `events` de module.json.',
    permission: null,
    input: z.object({
      name: z.string().max(40).describe('sans le nom du module'),
      clientId: Id.nullable().optional(),
      data: z.record(z.string().max(40), Scalar).default({}),
    }),
    returns: 'void',
    run: ({ name, clientId, data }, { moduleId, manifest, draft }: AppCaller) => {
      if (!manifest.events.some((event) => event.name === name))
        throw new AppError(`Déclare « ${name} » dans events de module.json.`);
      // Pas encore en ligne : il n'est dans aucun registre, personne ne l'écoute
      if (draft) return;
      // Personne n'annonce rien sur un client qu'il ne suit pas
      if (clientId && salesScope() !== null) assertLeadAccess(clientId);
      emit(`${moduleId}.${name}` as never, { leadId: clientId ?? null, data: data as never });
    },
  }),
  defineMethod({
    name: 'modules.ask',
    about:
      'Appelle un service prêté par un autre module écrit dans l’application : « <module>.<nom> ». Null s’il est éteint.',
    permission: null,
    input: z.object({ service: z.string().max(90), input: z.unknown().optional() }),
    returns: 'any | null',
    run: ({ service: name, input }) => {
      const run = service(name as never) as unknown as BuiltService | null;
      // Un service d'un module livré attend d'autres arguments, et ne vérifie pas les droits d'un module
      return run && builtServices.has(run) ? run(input) : null;
    },
  }),
  defineMethod({
    name: 'server.run',
    about: 'Lance une `action` de server.js, et rend ce qu’elle renvoie.',
    permission: null,
    input: z.object({ name: z.string().max(60), input: z.unknown().optional() }),
    returns: 'any',
    run: ({ name, input }, { runAction }: AppCaller) => runAction(name, input),
  }),
  defineMethod({
    name: 'server.start',
    about:
      'Lance une `action` longue de server.js sans l’attendre, dix minutes au plus : lire un site, chercher sur le web. L’action écrit où elle en est dans core.data et prévient avec events.emit.',
    permission: null,
    input: z.object({ name: z.string().max(60), input: z.unknown().optional() }),
    returns: 'void',
    run: ({ name, input }, { startAction }: AppCaller) => startAction(name, input),
  }),
];

export type BuiltService = (input: unknown) => Promise<unknown>;
/** Services qui suivent les règles d'ici : une seule entrée, en JSON */
export const builtServices = new WeakSet<BuiltService>();

export const APP_METHODS: readonly CoreMethod<AppCaller>[] = [
  ...OWN,
  ...(CORE_METHODS as readonly CoreMethod<AppCaller>[]),
];
const byName = new Map(APP_METHODS.map((method) => [method.name, method]));
const WRITES = new Set(['data.create', 'data.createMany', 'data.update', 'data.remove']);
export async function callApp(name: string, input: unknown, caller: AppCaller): Promise<unknown> {
  // Écrire ne vise jamais que ses propres données. Le dire vaut mieux que de les confondre.
  const module = WRITES.has(name) ? (input as { module?: unknown } | null)?.module : undefined;
  if (module !== undefined && module !== caller.moduleId)
    throw new AppError(
      'Un module lit les données d’un autre, il ne les change pas. Demande-lui avec core.modules.ask.',
      403,
    );
  return callMethod(byName, name, input, caller);
}

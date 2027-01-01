/**
 * What the core adds for a module written in the application: its data, its settings, the network, the other modules
 */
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
  /** Accepted sites */
  hosts: readonly string[];
  /** Reading another module's data: requested, and accepted by an administrator */
  canRead: (module: string) => boolean;
  /** Null: that other module is off, or not for this person */
  manifestOf: (module: string) => AppManifest | null;
  /** Runs an action of its `server.js` */
  runAction: (name: string, input: unknown) => Promise<unknown>;
  /** The same, without waiting for it */
  startAction: (name: string, input: unknown) => void;
  /**
   * The call comes from its `server.js`, not from a page. Anyone can open a page, and its call can be rewritten in the
   * browser: a key only serves what the module planned.
   */
  fromServer: boolean;
  /** In the editor, before any publishing */
  draft: boolean;
}

export const PAGE_SECRET =
  'A key can only be used in server.js: make it an action, and call it with core.server.run.';

const Collection = CollectionName.describe('any name, created with the first entry: “visits”');
const Id = z.number().int().positive();
const From = z
  .string()
  .max(40)
  .optional()
  .describe('another module, “expenses”, to declare in reads; without it, this one');

/** Which module's data we read. Its own, or another, with an administrator's consent and the person's rights. */
function sourceOf(module: string | undefined, collection: string, caller: AppCaller): string {
  if (module === undefined || module === caller.moduleId) {
    assertMay('read', collection, caller);
    return caller.moduleId;
  }
  if (!caller.manifest.reads.includes(module))
    throw new AppError(`Add “${module}” to reads in module.json to read its data.`, 403);
  if (!caller.canRead(module))
    throw new AppError(`First allow this module to read the data of “${module}”.`, 403);
  const manifest = caller.manifestOf(module);
  if (!manifest)
    throw new AppError(`The module “${module}” is off, or you don’t have access to it.`, 404);
  if (manifest.collections[collection]?.read && salesScope() !== null)
    throw new AppError(ADMIN, 403);
  return module;
}
const ADMIN = 'Only an administrator can do that.';
/** `collections` from module.json: what a page may not do in someone else's place. `server.js` checks for itself. */
function assertMay(
  what: 'read' | 'create' | 'update' | 'remove',
  collection: string,
  { manifest, moduleId, fromServer }: AppCaller,
  id?: number,
): void {
  const who: AppWho | undefined = manifest.collections[collection]?.[what];
  const user = currentUser();
  if (!who || fromServer) return;
  if (who === 'server') throw new AppError('Only server.js can do that.', 403);
  if (!user || user.role === 'admin') return;
  if (who === 'author' && getRecord(moduleId, collection, id!).createdBy?.id === user.id) return;
  throw new AppError(
    who === 'admin' ? ADMIN : 'Only the person who added it, or an administrator, can do that.',
    403,
  );
}
/** With `log`, what changes in its data is recorded in the sales audit log, or nothing changes */
function logged<T>(
  { moduleId, manifest, can }: AppCaller,
  log: string | undefined,
  saleId: unknown,
  run: () => T,
): T {
  if (log === undefined) return run();
  if (!manifest.sale?.journal?.actions[log])
    throw new AppError(`Declare “${log}” in sale.journal.actions of module.json.`);
  if (!can('sales:write'))
    throw new AppError('Add “sales:write” to permissions to write to the journal.', 403);
  if (typeof saleId !== 'number')
    throw new AppError('Only an entry with a saleId can go in the sales journal.');
  return auditedSale(`${moduleId}.${log}`, saleId, run);
}
const Log = z
  .string()
  .max(40)
  .optional()
  .describe('writes it in the sales journal: a name from sale.journal.actions');
const Data = z.record(z.string().max(80), z.unknown());
const Scalar = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const Where = z
  .record(z.string().max(80), Scalar)
  .optional()
  .describe('exact values: { step: "todo" }');
const RECORD =
  '{ id: number; clientId: number | null; createdAt: string; updatedAt: string; createdBy: { id: number; name: string } | null; …your fields }';

const OWN: readonly CoreMethod<AppCaller>[] = [
  defineMethod({
    name: 'data.list',
    about:
      'The entries kept by this module. A clientId field ties them to a client: a salesperson then sees only those of their own clients. With module, those of another module, read-only.',
    permission: null,
    input: z.object({
      collection: Collection,
      module: From,
      clientId: Id.optional(),
      where: Where,
      sort: z.string().max(80).optional().describe('one of your fields, or createdAt, updatedAt'),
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
    about: 'How many entries.',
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
    about: 'One entry.',
    permission: null,
    input: z.object({ collection: Collection, module: From, id: Id }),
    returns: RECORD,
    run: ({ module, collection, id }, caller: AppCaller) =>
      getRecord(sourceOf(module, collection, caller), collection, id),
  }),
  defineMethod({
    name: 'data.create',
    about:
      'Keeps an entry: any JSON object. A saleId field ties it to a sale: it is erased with the sale.',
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
    about: 'Keeps several at once, all or none.',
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
    about: 'Changes some fields; the others stay.',
    permission: null,
    input: z.object({
      collection: Collection,
      id: Id,
      data: Data,
      since: z
        .string()
        .max(40)
        .optional()
        .describe('its updatedAt, as you read it: refused if the entry has changed since'),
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
    about: 'Erases an entry for good.',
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
      'The settings declared in module.json, with their values. Changed in Settings → Modules.',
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
      'Talks to another service in JSON. Its site must be in `hosts`. A key is declared in `secrets` and written {{NAME}} in a header or the address, only in server.js: a page goes through an `action`, which checks what it receives.',
    permission: null,
    input: z.object({
      url: z.string().max(2000).describe('https://…'),
      method: z.enum(['GET', 'POST']).default('GET'),
      headers: z.record(z.string().max(80), z.string().max(1000)).optional(),
      body: z.unknown().optional().describe('sent as JSON'),
    }),
    returns: 'any',
    run: async ({ url, method, headers = {}, body }, caller: AppCaller) => {
      const filled = (text: string) =>
        text.replace(/\{\{([A-Z][A-Z0-9_]*)\}\}/g, (_, name: string) => {
          if (!caller.fromServer) throw new AppError(PAGE_SECRET, 403);
          if (!caller.manifest.secrets.some((known) => known.name === name))
            throw new AppError(`The secret ${name} is not declared in module.json.`);
          const value = readSecret(caller.moduleId, name);
          if (!value) throw new AppError(`First enter this module’s secret ${name}.`, 409);
          return value;
        });
      // The site is read before setting a key: the key never chooses where it goes
      let host: string;
      try {
        const target = new URL(url);
        host = target.hostname.toLowerCase();
        if (target.protocol !== 'https:') throw new Error();
      } catch {
        throw new AppError('core.http.json: the address must start with https://');
      }
      if (!caller.manifest.hosts.includes(host))
        throw new AppError(`Add “${host}” to hosts in module.json to talk to it.`, 403);
      if (!caller.hosts.includes(host))
        throw new AppError(`First let this module talk to “${host}”.`, 403);
      const address = filled(url);
      if (new URL(address).hostname.toLowerCase() !== host)
        throw new AppError('A secret cannot go in the site’s name.', 403);
      const sent = Object.fromEntries(
        Object.entries(headers).map(([key, value]) => [key, filled(value)]),
      );
      return fetchPublicJson(address, {
        method,
        headers: sent,
        ...(body !== undefined && { body: JSON.stringify(body) }),
        // A redirect to a site that was not accepted would take the data elsewhere
        secret: true,
        timeoutMs: 20_000,
      });
    },
  }),
  defineMethod({
    name: 'events.emit',
    about: 'Tells the other modules. The event is declared in `events` of module.json.',
    permission: null,
    input: z.object({
      name: z.string().max(40).describe('without the module’s name'),
      clientId: Id.nullable().optional(),
      data: z.record(z.string().max(40), Scalar).default({}),
    }),
    returns: 'void',
    run: ({ name, clientId, data }, { moduleId, manifest, draft }: AppCaller) => {
      if (!manifest.events.some((event) => event.name === name))
        throw new AppError(`Declare “${name}” in events of module.json.`);
      // Not live yet: it is in no registry, nobody listens to it
      if (draft) return;
      // Nobody announces anything about a client they don't follow
      if (clientId && salesScope() !== null) assertLeadAccess(clientId);
      emit(`${moduleId}.${name}` as never, { leadId: clientId ?? null, data: data as never });
    },
  }),
  defineMethod({
    name: 'modules.ask',
    about:
      'Calls a service offered by another module written in the app: “<module>.<name>”. Null if that module is off.',
    permission: null,
    input: z.object({ service: z.string().max(90), input: z.unknown().optional() }),
    returns: 'any | null',
    run: ({ service: name, input }) => {
      const run = service(name as never) as unknown as BuiltService | null;
      // A shipped module's service expects other arguments, and does not check a module's permissions
      return run && builtServices.has(run) ? run(input) : null;
    },
  }),
  defineMethod({
    name: 'server.run',
    about: 'Runs an `action` from server.js, and returns what it returns.',
    permission: null,
    input: z.object({ name: z.string().max(60), input: z.unknown().optional() }),
    returns: 'any',
    run: ({ name, input }, { runAction }: AppCaller) => runAction(name, input),
  }),
  defineMethod({
    name: 'server.start',
    about:
      'Starts a long `action` from server.js without waiting for it, ten minutes at most: reading a website, searching the web. The action writes its progress in core.data and announces it with events.emit.',
    permission: null,
    input: z.object({ name: z.string().max(60), input: z.unknown().optional() }),
    returns: 'void',
    run: ({ name, input }, { startAction }: AppCaller) => startAction(name, input),
  }),
];

export type BuiltService = (input: unknown) => Promise<unknown>;
/** Services that follow the rules here: a single input, as JSON */
export const builtServices = new WeakSet<BuiltService>();

export const APP_METHODS: readonly CoreMethod<AppCaller>[] = [
  ...OWN,
  ...(CORE_METHODS as readonly CoreMethod<AppCaller>[]),
];
const byName = new Map(APP_METHODS.map((method) => [method.name, method]));
const WRITES = new Set(['data.create', 'data.createMany', 'data.update', 'data.remove']);
export async function callApp(name: string, input: unknown, caller: AppCaller): Promise<unknown> {
  // Writing only ever targets its own data. Better to say it than to mix them up.
  const module = WRITES.has(name) ? (input as { module?: unknown } | null)?.module : undefined;
  if (module !== undefined && module !== caller.moduleId)
    throw new AppError(
      'A module reads another one’s data, it doesn’t change it. Ask it with core.modules.ask.',
      403,
    );
  return callMethod(byName, name, input, caller);
}

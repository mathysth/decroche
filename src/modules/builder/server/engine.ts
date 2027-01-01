/**
 * Plugs the live modules into the registry, on the same footing as those in src/modules: menu, settings, events,
 * services. All they do goes through the core, with their permissions and those of the signed-in person.
 */
import {
  AppError,
  currentUser,
  eventPermission,
  isModuleActive,
  isReadOnly,
  ownMailboxes,
  runAsTool,
  runAsUser,
  salesScope,
  assertLeadAccess,
  setBuiltModules,
  type CurrentUser,
  type LocaleTexts,
  type ModuleEvent,
  type ServerModule,
} from '../../../sdk/server.js';

import {
  tradeManifest,
  type AppGrant,
  type AppJournal,
  type AppManifest,
  type AppPage,
  type AppTrade,
  type LiveApp,
} from '../shared/app.js';
import { builtServices, callApp, type AppCaller, type BuiltService } from './methods.js';
import { ModuleCodeError, runJob, type Host, type Job } from './runtime.js';
import { isOriginal, shippedIds } from './shipped.js';
import { clientValues, fieldValues, saleData } from './records.js';
import { builtVersion, listApps, writeLog, type Built } from './store.js';

export interface Running {
  id: string;
  version: number;
  built: Built;
  granted: AppGrant;
  original: boolean;
}
let running = new Map<string, Running>();
/** `adminOnly`: as if it did not exist for a salesperson. A job with no signed-in person goes through. */
const isOpen = ({ adminOnly }: AppManifest): boolean => !adminOnly || salesScope() === null;
/** Off, or not for this person: null */
export function runningApp(id: string): Running | null {
  const app = isModuleActive(id) ? running.get(id) : undefined;
  return app && isOpen(app.built.manifest) ? app : null;
}

/** A module that answers itself in a loop stops: at most this many nested jobs */
const MAX_DEPTH = 8;

export interface Runnable {
  id: string;
  manifest: AppManifest;
  server: string | null;
  granted: AppGrant;
  draft: boolean;
  texts?: LocaleTexts;
}
/** Jobs started without being awaited: we don't restart in the middle */
const working = new Set<Promise<unknown>>();
const MAX_WORKING = 10;
export const isWorking = (): boolean => working.size > 0;

/**
 * Permissions requested AND accepted. In the editor, being requested is enough for reading: it is the administrator
 * looking.
 */
export function callerOf(app: Runnable, depth = 0, fromServer = false): AppCaller {
  const { id, manifest, granted, draft } = app;
  return {
    moduleId: id,
    manifest,
    draft,
    fromServer,
    // Like `collections`: this file checks what it does itself
    fileRules: fromServer ? undefined : manifest.files,
    hosts: granted.hosts,
    can: (permission) =>
      manifest.permissions.includes(permission) &&
      (granted.permissions.includes(permission) || (draft && isReadOnly(permission))),
    canRead: (module) =>
      manifest.reads.includes(module) && (granted.reads.includes(module) || draft),
    manifestOf: (module) => runningApp(module)?.built.manifest ?? null,
    runAction: (name, input) => run(app, { kind: 'action', name, input }, depth + 1),
    startAction: (name, input) => {
      if (working.size >= MAX_WORKING)
        throw new AppError('Trop de travaux tournent déjà. Réessaie dans un moment.', 409);
      const work = run(app, { kind: 'action', name, input, long: true }, depth + 1)
        // The error is already in its log
        .catch(() => undefined)
        .finally(() => working.delete(work));
      working.add(work);
    },
  };
}

export async function run(app: Runnable, job: Job, depth = 0): Promise<unknown> {
  if (!app.server) throw new AppError('Ce module n’a pas de fichier server.js.');
  if (depth > MAX_DEPTH) throw new AppError('server.js s’appelle lui-même en boucle.');
  const caller = callerOf(app, depth, true);
  /** The last call the core could not understand: server.js may let it through as its own error */
  let misuse: string | null = null;
  const host: Host = {
    call: async (method, input) => {
      try {
        return await callApp(method, input, caller);
      } catch (error) {
        if (error instanceof AppError && error.status === 422) misuse = error.message;
        throw error;
      }
    },
    log: (level, text) => writeLog(app.id, level, text),
  };
  try {
    return await runJob(app.server, job, host);
  } catch (error) {
    const said = error instanceof Error ? error.message : String(error);
    // The server speaks French, even when the module is written in another language
    const message = app.texts?.fr?.[said] ?? said;
    writeLog(app.id, 'error', `${job.kind} « ${job.name} » : ${message}`);
    if (error instanceof AppError) throw error;
    const isBug = said === misuse || (error instanceof ModuleCodeError && error.isBug);
    throw new AppError(message, isBug ? 422 : 400);
  }
}

export const codeOf = ({ id, built, granted }: Running): Runnable => ({
  id,
  manifest: built.manifest,
  server: built.server,
  granted,
  draft: false,
  texts: built.code.texts,
});

/** An event as modules read it */
export interface AppEventMessage {
  name: string;
  clientId: number | null;
  at: string;
  data: unknown;
}
export const toMessage = ({ name, leadId, at, data }: ModuleEvent): AppEventMessage => ({
  name,
  clientId: leadId,
  at,
  data,
});

/** What it keeps on a sale: whether there is something, and what the log compares before and after an action */
const saleHooks = (id: string, journal: AppJournal | undefined): ServerModule['sale'] => ({
  detail: (saleId) => (saleData(id, saleId).length ? true : null),
  audited: (saleId) => {
    const kept = journal ? saleData(id, saleId) : [];
    if (!kept.length) return null;
    const read = (key: string) => {
      const values = kept.map((data) => data[key] ?? null).filter((value) => value !== null);
      return values.length > 1 ? values : (values[0] ?? null);
    };
    return {
      values: Object.fromEntries(
        Object.keys(journal!.fields).map((key) => [`${id}.${key}`, read(key)]),
      ),
      marks: { [id]: true },
    };
  },
});

function toModule(app: Running): ServerModule {
  const { id, version, built } = app;
  const { manifest, wiring } = built;
  const code = codeOf(app);
  const services = Object.fromEntries(
    (wiring?.service ?? []).map((name) => {
      const call: BuiltService = async (input) =>
        isOpen(manifest) ? run(code, { kind: 'service', name, input }) : null;
      builtServices.add(call);
      return [`${id}.${name}`, call];
    }),
  );
  return {
    manifest: {
      id,
      name: manifest.name,
      description: manifest.description,
      version: String(version),
      category: manifest.category,
      // Published or shipped with us: on as long as nobody turns it off
      enabledByDefault: manifest.enabledByDefault ?? true,
      ...tradeManifest(manifest.trade),
      requires: ['builder'],
      events: manifest.events.map(({ name, about }) => ({ name: `${id}.${name}`, about })),
      settings: manifest.settings,
    },
    services: services as ServerModule['services'],
    lead: manifest.clientFields.length
      ? {
          facts: (leadId) => {
            const values = clientValues(id, manifest.clientFields, leadId);
            return Object.values(values).some((list) => list.length) ? values : null;
          },
        }
      : undefined,
    sale: manifest.sale && saleHooks(id, manifest.sale.journal),
    exportColumns: manifest.clientFields.map(({ key, label, ...field }) => ({
      header: label.toLowerCase(),
      value: (leadId) => clientValues(id, [{ key, label, ...field }], leadId)[key]!.join(', '),
    })),
    ai: {
      // A version published before the assistant could act says nothing about it
      actions: (manifest.assistant ?? []).map((offered) => ({
        ...offered,
        adminOnly: offered.adminOnly || manifest.adminOnly,
        to: manifest.pages.length
          ? `/m/${[id, manifest.pages[0]!.path].filter(Boolean).join('/')}`
          : undefined,
        run: (input) => run(code, { kind: 'action', name: offered.action, input }),
      })),
      filters: manifest.clientFields
        .filter(({ filter }) => filter)
        .map((field) => ({
          key: field.key,
          about: `${manifest.name} : ${field.label}`,
          options: () => fieldValues(id, field).map((name) => ({ id: name, name })),
        })),
    },
    on: Object.fromEntries(
      (wiring?.on ?? []).map((name) => [
        name,
        async (event: ModuleEvent) => {
          const wanted = eventPermission(name);
          if (wanted && !callerOf(code).can(wanted)) return;
          // The error is already in its log
          await runAsTool(() => run(code, { kind: 'on', name, input: toMessage(event) })).catch(
            () => undefined,
          );
        },
      ]),
    ) as ServerModule['on'],
  };
}

/** To call at startup, after a restore and after each publishing */
export function refreshApps(): void {
  const next = new Map<string, Running>();
  for (const { id, liveVersion, granted } of listApps()) {
    const built = liveVersion === null ? null : builtVersion(id, liveVersion);
    if (built)
      next.set(id, { id, version: liveVersion!, built, granted, original: isOriginal(id) });
  }
  running = next;
  setBuiltModules([...next.values()].map(toModule), shippedIds());
}

const CONDITIONS: Record<NonNullable<AppPage['when']>, () => boolean> = {
  mailbox: () => ownMailboxes().length > 0,
};
const inMenu = ({ when, menu }: AppPage): boolean =>
  menu !== false && (!when || CONDITIONS[when]());

export const liveApps = (): LiveApp[] =>
  [...running.values()]
    .filter(({ id, built }) => isModuleActive(id) && isOpen(built.manifest))
    .map(({ id, version, original, built: { manifest } }) => ({
      id,
      version,
      original,
      name: manifest.name,
      icon: manifest.icon,
      category: manifest.category ?? null,
      pages: manifest.pages
        .filter(({ adminOnly }) => !adminOnly || salesScope() === null)
        .map((page) => ({ ...page, menu: inMenu(page) })),
      client: manifest.client
        ? { label: manifest.client.label, tab: manifest.client.tab === true }
        : null,
      found: manifest.found ? { label: manifest.found.label } : null,
      sale: manifest.sale ? { label: manifest.sale.label, menu: manifest.sale.menu } : null,
      clientFields: manifest.clientFields,
    }));

/** What the enabled modules say about their data: everyone's, or the administrators' */
export const runningCollections = (adminOnly: boolean) =>
  [...running.values()]
    .filter(({ id }) => isModuleActive(id))
    .flatMap(({ id, built: { manifest } }) =>
      Object.entries(manifest.collections).flatMap(([collection, { about, read }]) =>
        about && (!!manifest.adminOnly || read === 'admin') === adminOnly
          ? [{ module: id, collection, about }]
          : [],
      ),
    );
/** And about their files */
export const runningFiles = (adminOnly: boolean) =>
  [...running.values()]
    .filter(({ id, built }) => isModuleActive(id) && !!built.manifest.adminOnly === adminOnly)
    .flatMap(({ id, built }) =>
      built.manifest.files?.about ? [{ module: id, about: built.manifest.files.about }] : [],
    );

/** The past of a disabled module stays readable */
export const journals = (): Record<string, AppJournal> =>
  Object.fromEntries(
    [...running.values()].flatMap(({ id, built }) => {
      const journal = built.manifest.sale?.journal;
      return journal ? [[id, journal]] : [];
    }),
  );

const saleTexts = (sale: AppManifest['sale']) => [
  sale?.label,
  sale?.menu?.label,
  sale?.menu?.empty,
  sale?.journal?.note,
  ...Object.values(sale?.journal?.actions ?? {}),
  ...Object.values(sale?.journal?.fields ?? {}).map(({ label }) => label),
];

const tradeTexts = ({
  kinds = [],
  fields = [],
  fit,
  columns = [],
  examples = [],
  targets = [],
  exclude = [],
}: AppTrade = {}) => [
  ...kinds.flatMap(({ label, plural, sized, opening }) => [label, plural, sized, opening]),
  ...fields.flatMap(({ label, unit, choices = [] }) => [label, unit, ...choices]),
  ...Object.values(fit ?? {}),
  ...columns.flatMap(({ label, description }) => [label, description]),
  ...examples,
  ...targets.flatMap(({ label, hint }) => [label, hint]),
  ...exclude.map(({ reason }) => reason),
];

/** What the application shows of a module without opening its page: the rest of its translations ships with its code */
export function cardTexts(): LocaleTexts {
  const texts: Record<'fr' | 'en', Record<string, string>> = { fr: {}, en: {} };
  for (const { built } of running.values()) {
    const { name, description, pages, client, found, sale, clientFields, settings } =
      built.manifest;
    const offered = built.manifest.assistant ?? [];
    const shown = [
      name,
      description,
      client?.label,
      found?.label,
      ...saleTexts(sale),
      ...tradeTexts(built.manifest.trade),
      ...offered.flatMap(({ label, input }) => [
        label,
        ...Object.values(input).flatMap((field) => [
          field.label,
          ...Object.values(field.choices ?? {}),
        ]),
      ]),
      ...clientFields.flatMap(({ label, say }) => [label, say]),
      ...pages.flatMap(({ label, words }) => [label, words]),
      ...settings.flatMap((field) => [
        field.label,
        field.help,
        ...('choices' in field ? (field.choices ?? []).map(({ label }) => label) : []),
      ]),
    ];
    for (const locale of ['fr', 'en'] as const)
      for (const text of shown) {
        const translated = text && built.code.texts?.[locale]?.[text];
        if (translated) texts[locale][text] ??= translated;
      }
  }
  return texts;
}

/* ---- Scheduled jobs --------------------------------------------------------------------------------------------------- */

const EVERY = { hour: 3_600_000, day: 86_400_000 };
/** Last run of each job, in memory: on restart, we wait one round rather than run two */
const lastRun = new Map<string, number>();
let clock: NodeJS.Timeout | null = null;
export function startClock(): void {
  const started = Date.now();
  clock ??= setInterval(() => {
    for (const app of running.values()) {
      if (!isModuleActive(app.id)) continue;
      for (const { name, every } of app.built.wiring?.task ?? []) {
        const key = `${app.id}.${name}`;
        if (Date.now() - (lastRun.get(key) ?? started) < EVERY[every]) continue;
        lastRun.set(key, Date.now());
        void run(codeOf(app), { kind: 'task', name, input: undefined }).catch(() => undefined);
      }
    }
  }, 60_000);
  clock.unref();
}

/* ---- What is happening, out to the open pages ---------------------------------------------------------------------------- */

interface Listener {
  user: CurrentUser;
  send: (message: AppEventMessage) => void;
}
const listeners = new Set<Listener>();

export function listen(send: Listener['send']): () => void {
  const user = currentUser();
  if (!user) throw new AppError('Connecte-toi pour continuer.', 403);
  const listener = { user, send };
  listeners.add(listener);
  return () => listeners.delete(listener);
}
/** A salesperson learns nothing about a client they don't follow */
export function broadcast(event: ModuleEvent): void {
  const message = toMessage(event);
  /** “expenses.added”: what an administrator-only module announces does not leave the administrators */
  const from = running.get(event.name.split('.')[0]!)?.built.manifest;
  for (const { user, send } of listeners)
    runAsUser(user, () => {
      try {
        if (from && !isOpen(from)) return;
        if (event.leadId !== null && salesScope() !== null) assertLeadAccess(event.leadId);
      } catch {
        return;
      }
      send(message);
    });
}

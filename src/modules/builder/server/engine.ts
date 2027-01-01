/**
 * Branche les modules en ligne dans le registre, au même titre que ceux de src/modules : menu, réglages, événements,
 * services. Tout ce qu'ils font passe par le core, avec leurs droits et ceux de la personne connectée.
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
/** `adminOnly` : comme s'il n'existait pas pour un commercial. Un travail sans personne connectée passe. */
const isOpen = ({ adminOnly }: AppManifest): boolean => !adminOnly || salesScope() === null;
/** Éteint, ou pas pour cette personne : null */
export function runningApp(id: string): Running | null {
  const app = isModuleActive(id) ? running.get(id) : undefined;
  return app && isOpen(app.built.manifest) ? app : null;
}

/** Un module qui se répond à lui-même en boucle s'arrête : au plus tant de travaux emboîtés */
const MAX_DEPTH = 8;

export interface Runnable {
  id: string;
  manifest: AppManifest;
  server: string | null;
  granted: AppGrant;
  draft: boolean;
  texts?: LocaleTexts;
}
/** Les travaux lancés sans être attendus : on ne redémarre pas au milieu */
const working = new Set<Promise<unknown>>();
const MAX_WORKING = 10;
export const isWorking = (): boolean => working.size > 0;

/** Droits demandés ET acceptés. Dans l'éditeur, lire suffit d'être demandé : c'est l'administrateur qui regarde. */
export function callerOf(app: Runnable, depth = 0, fromServer = false): AppCaller {
  const { id, manifest, granted, draft } = app;
  return {
    moduleId: id,
    manifest,
    draft,
    fromServer,
    // Comme `collections` : ce fichier vérifie lui-même ce qu'il fait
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
        // L'erreur est déjà dans son journal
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
    // Le serveur parle français, même quand le module est écrit dans une autre langue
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

/** Un événement tel que les modules le lisent */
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

/** Ce qu'il garde sur une vente : s'il y a quelque chose, et ce que le journal compare avant et après un geste */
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
      // Mis en ligne ou livré avec nous : allumé tant que personne ne l'éteint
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
      // Une version mise en ligne avant que l'assistant sache agir n'en dit rien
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
          // L'erreur est déjà dans son journal
          await runAsTool(() => run(code, { kind: 'on', name, input: toMessage(event) })).catch(
            () => undefined,
          );
        },
      ]),
    ) as ServerModule['on'],
  };
}

/** À appeler au démarrage, après une restauration et après chaque mise en ligne */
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

/** Ce que les modules allumés disent de leurs données : celles de tout le monde, ou celles des administrateurs */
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
/** Et de leurs fichiers */
export const runningFiles = (adminOnly: boolean) =>
  [...running.values()]
    .filter(({ id, built }) => isModuleActive(id) && !!built.manifest.adminOnly === adminOnly)
    .flatMap(({ id, built }) =>
      built.manifest.files?.about ? [{ module: id, about: built.manifest.files.about }] : [],
    );

/** Le passé d'un module éteint reste lisible */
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

/** Ce que l'application affiche d'un module sans ouvrir sa page : le reste de ses traductions part avec son code */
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

/* ---- Travaux réguliers ------------------------------------------------------------------------------------------------ */

const EVERY = { hour: 3_600_000, day: 86_400_000 };
/** Dernier passage de chaque travail, en mémoire : au redémarrage, on attend un tour plutôt que d'en jouer deux */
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

/* ---- Ce qui se passe, jusqu'aux pages ouvertes --------------------------------------------------------------------------- */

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
/** Un commercial n'apprend rien d'un client qu'il ne suit pas */
export function broadcast(event: ModuleEvent): void {
  const message = toMessage(event);
  /** « expenses.added » : ce qu'annonce un module réservé aux administrateurs ne sort pas de chez eux */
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

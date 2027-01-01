/**
 * Le bac à sable de `server.js` : un petit moteur JavaScript (QuickJS) dans WebAssembly, à neuf à chaque appel. Il n'a ni
 * disque, ni réseau, ni accès à ce serveur : seulement les fonctions données ici. Temps et mémoire comptés, pour qu'un
 * module qui boucle ne bloque que lui.
 */
import variant from '@jitl/quickjs-wasmfile-release-sync';
import {
  newQuickJSWASMModuleFromVariant,
  type QuickJSContext,
  type QuickJSDeferredPromise,
  type QuickJSSyncVariant,
  type QuickJSWASMModule,
} from 'quickjs-emscripten-core';

const LIMITS = {
  memory: 48 * 1024 * 1024,
  stack: 512 * 1024,
  /** Calcul pur, hors attente du core */
  cpuMs: 1_000,
  /** Du début à la fin, réponses de l'IA et du réseau comprises */
  totalMs: 120_000,
  /** Le même, pour un travail que personne n'attend */
  longMs: 600_000,
};

export type JobKind = 'on' | 'action' | 'service' | 'task';
export interface Job {
  /** Lancé sans attendre sa réponse */
  long?: boolean;
  kind: JobKind;
  name: string;
  input: unknown;
}
export interface Host {
  /** Répond à `core.x.y(input)` */
  call: (method: string, input: unknown) => Promise<unknown>;
  log: (level: 'info' | 'error', text: string) => void;
}
export interface Wiring {
  on: string[];
  action: string[];
  service: string[];
  task: { name: string; every: 'hour' | 'day' }[];
}

/** Une erreur du module, à dire à son auteur */
export class ModuleCodeError extends Error {
  constructor(
    message: string,
    /** The code itself is wrong, as opposed to a sentence it throws for the person */
    readonly isBug = false,
  ) {
    super(message);
    this.name = 'ModuleCodeError';
  }
}

const PRELUDE = `
(() => {
  const host = globalThis.__host, log = globalThis.__log;
  delete globalThis.__host; delete globalThis.__log;
  const text = (value) => typeof value === 'string' ? value : value instanceof Error ? value.message : JSON.stringify(value);
  const say = (level) => (...values) => log(level, values.map(text).join(' '));
  globalThis.console = { log: say('info'), info: say('info'), debug: say('info'), warn: say('info'), error: say('error') };
  const space = (path) => new Proxy(() => {}, {
    get: (_, key) => typeof key === 'string' && key !== 'then' ? space(path ? path + '.' + key : key) : undefined,
    apply: (_, __, [input]) => host(path, JSON.stringify(input ?? {})).then((answer) => answer === undefined ? undefined : JSON.parse(answer)),
  });
  const jobs = { on: {}, action: {}, service: {}, task: {} }, every = {};
  const add = (kind) => (name, run) => {
    if (typeof name !== 'string' || typeof run !== 'function') throw new Error(kind + '(nom, fonction) : il manque quelque chose.');
    (jobs[kind][name] ??= []).push(run);
  };
  globalThis.__decroche = {
    core: space(''), on: add('on'), action: add('action'), service: add('service'),
    task: (name, when, run) => { add('task')(name, run); every[name] = when === 'hour' ? 'hour' : 'day'; },
  };
  globalThis.__wiring = () => JSON.stringify({
    on: Object.keys(jobs.on), action: Object.keys(jobs.action), service: Object.keys(jobs.service),
    task: Object.keys(jobs.task).map((name) => ({ name, every: every[name] })),
  });
  globalThis.__run = async (kind, name, input) => {
    const runs = jobs[kind][name];
    if (!runs) throw new Error('« ' + name + ' » n’existe pas dans server.js.');
    let answer;
    for (const run of runs) answer = await run(input === undefined ? undefined : JSON.parse(input));
    return JSON.stringify(answer ?? null);
  };
})();`;

let engine: Promise<QuickJSWASMModule> | null = null;
const loadEngine = () =>
  (engine ??= newQuickJSWASMModuleFromVariant(
    // Ses types décrivent l'autre format du paquet ; l'objet reçu est le bon
    variant as unknown as QuickJSSyncVariant,
  ));

async function inSandbox<T>(
  code: string,
  host: Host,
  use: (context: QuickJSContext, guard: Guard) => Promise<T>,
): Promise<T> {
  const quickjs = await loadEngine();
  const runtime = quickjs.newRuntime({
    memoryLimitBytes: LIMITS.memory,
    maxStackSizeBytes: LIMITS.stack,
  });
  const context = runtime.newContext();
  const waiting = new Set<QuickJSDeferredPromise>();
  let spent = 0;
  let since = 0;
  let over = false;
  runtime.setInterruptHandler(() => over || spent + (performance.now() - since) > LIMITS.cpuMs);

  /** Tout ce qui fait tourner le module passe ici : son temps de calcul s'additionne */
  const guard: Guard = (action) => {
    since = performance.now();
    try {
      return action();
    } finally {
      spent += performance.now() - since;
    }
  };
  const drain = () =>
    guard(() => {
      const { error } = runtime.executePendingJobs();
      error?.dispose();
    });

  const hostCall = context.newFunction('host', (method, input) => {
    const name = context.getString(method!);
    const text = context.getString(input!);
    const deferred = context.newPromise();
    waiting.add(deferred);
    void host
      .call(name, JSON.parse(text))
      .then(
        (value) => {
          if (over) return;
          const answer = JSON.stringify(value ?? null);
          const handle = context.newString(answer);
          deferred.resolve(handle);
          handle.dispose();
        },
        (error: unknown) => {
          if (over) return;
          const handle = context.newError(error instanceof Error ? error.message : String(error));
          deferred.reject(handle);
          handle.dispose();
        },
      )
      .then(() => {
        if (over) return;
        waiting.delete(deferred);
        deferred.dispose();
        drain();
      });
    return deferred.handle;
  });
  const log = context.newFunction('log', (level, text) => {
    host.log(
      context.getString(level!) === 'error' ? 'error' : 'info',
      context.getString(text!).slice(0, 2_000),
    );
  });
  context.setProp(context.global, '__host', hostCall);
  context.setProp(context.global, '__log', log);
  hostCall.dispose();
  log.dispose();

  try {
    for (const [source, file] of [
      [PRELUDE, 'decroche.js'],
      [code, 'server.js'],
    ] as const) {
      const result = guard(() => context.evalCode(source, file));
      if (result.error) throw explain(context, result.error);
      result.value.dispose();
    }
    drain();
    return await use(context, Object.assign(guard, { drain }));
  } finally {
    over = true;
    try {
      for (const deferred of waiting) deferred.dispose();
      context.dispose();
      runtime.dispose();
    } catch (error) {
      // Mémoire du moteur en mauvais état : le prochain appel en prend un neuf
      console.error('[builder] bac à sable', error);
      engine = null;
    }
  }
}
interface Guard {
  <T>(action: () => T): T;
  drain?: () => void;
}

function explain(context: QuickJSContext, handle: Parameters<QuickJSContext['dump']>[0]): Error {
  const error = context.dump(handle) as
    { name?: string; message?: string; stack?: string } | string;
  handle.dispose();
  if (typeof error === 'string') return new ModuleCodeError(error);
  if (error?.message === 'interrupted')
    return new ModuleCodeError('server.js calcule trop longtemps : il a été arrêté.', true);
  if (/out of memory/i.test(error?.message ?? ''))
    return new ModuleCodeError('server.js prend trop de mémoire : il a été arrêté.', true);
  return new ModuleCodeError(
    error?.message || 'server.js s’est arrêté sans dire pourquoi.',
    !error?.message || /^(?:Type|Reference|Syntax|Range|Internal)Error$/.test(error.name ?? ''),
  );
}

/** Lit ce que server.js branche, sans rien lancer : un appel au core y est refusé */
export function readWiring(code: string): Promise<Wiring> {
  const idle: Host = {
    call: () =>
      Promise.reject(
        new Error('Le core s’appelle dans une fonction, pas au chargement du fichier.'),
      ),
    log: () => undefined,
  };
  return inSandbox(code, idle, async (context, guard) => {
    const result = guard(() => context.evalCode('__wiring()'));
    if (result.error) throw explain(context, result.error);
    const text = context.getString(result.value);
    result.value.dispose();
    return JSON.parse(text) as Wiring;
  });
}

export function runJob(
  code: string,
  { kind, name, input, long }: Job,
  host: Host,
): Promise<unknown> {
  return inSandbox(code, host, async (context, guard) => {
    const source = `__run(${JSON.stringify(kind)}, ${JSON.stringify(name)}, ${
      input === undefined ? 'undefined' : JSON.stringify(JSON.stringify(input))
    })`;
    const started = guard(() => context.evalCode(source));
    if (started.error) throw explain(context, started.error);
    const promise = started.value;
    const settled = context.resolvePromise(promise);
    promise.dispose();
    guard.drain?.();
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new ModuleCodeError(`« ${name} » a mis trop longtemps à répondre.`)),
        long || kind === 'task' ? LIMITS.longMs : LIMITS.totalMs,
      );
    });
    try {
      const result = await Promise.race([settled, late]);
      if (result.error) throw explain(context, result.error);
      const text = context.getString(result.value);
      result.value.dispose();
      return JSON.parse(text) as unknown;
    } finally {
      clearTimeout(timer);
    }
  });
}

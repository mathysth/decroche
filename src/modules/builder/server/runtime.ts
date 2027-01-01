/**
 * The sandbox for `server.js`: a small JavaScript engine (QuickJS) in WebAssembly, fresh on each call. It has no disk,
 * no network, no access to this server: only the functions given here. Time and memory are metered, so a module that
 * loops only blocks itself.
 */
import variant from '@jitl/quickjs-wasmfile-release-sync';
import {
  newQuickJSWASMModuleFromVariant,
  type QuickJSContext,
  type QuickJSDeferredPromise,
  type QuickJSSyncVariant,
  type QuickJSWASMModule,
} from 'quickjs-emscripten-core';

import { errorText } from '../../../sdk/database.js';

const LIMITS = {
  memory: 48 * 1024 * 1024,
  stack: 512 * 1024,
  /** Pure computation, excluding waits on the core */
  cpuMs: 1_000,
  /** From start to finish, AI and network responses included */
  totalMs: 120_000,
  /** The same, for a job nobody is waiting for */
  longMs: 600_000,
};

export type JobKind = 'on' | 'action' | 'service' | 'task';
export interface Job {
  /** Started without waiting for its answer */
  long?: boolean;
  kind: JobKind;
  name: string;
  input: unknown;
}
export interface Host {
  /** Answers `core.x.y(input)` */
  call: (method: string, input: unknown) => Promise<unknown>;
  log: (level: 'info' | 'error', text: string) => void;
}
export interface Wiring {
  on: string[];
  action: string[];
  service: string[];
  task: { name: string; every: 'hour' | 'day' }[];
}

/** An error in the module, to tell its author */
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
    if (typeof name !== 'string' || typeof run !== 'function') throw new Error(kind + '(name, function): something is missing.');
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
    if (!runs) throw new Error('“' + name + '” does not exist in server.js.');
    let answer;
    for (const run of runs) answer = await run(input === undefined ? undefined : JSON.parse(input));
    return JSON.stringify(answer ?? null);
  };
})();`;

let engine: Promise<QuickJSWASMModule> | null = null;
const loadEngine = () =>
  (engine ??= newQuickJSWASMModuleFromVariant(
    // Its types describe the package's other format; the object received is the right one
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

  /** Everything that makes the module run goes through here: its compute time adds up */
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
        (failure: unknown) => {
          if (over) return;
          // SQLite's own words: the query and its values stay here
          const handle = context.newError(errorText(failure));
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
      // Engine memory in a bad state: the next call takes a new one
      console.error('[builder] sandbox', error);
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
    return new ModuleCodeError('server.js ran for too long: it was stopped.', true);
  if (/out of memory/i.test(error?.message ?? ''))
    return new ModuleCodeError('server.js used too much memory: it was stopped.', true);
  return new ModuleCodeError(
    error?.message || 'server.js stopped without saying why.',
    !error?.message || /^(?:Type|Reference|Syntax|Range|Internal)Error$/.test(error.name ?? ''),
  );
}

/** Reads what server.js wires up, without running anything: a call to the core is refused there */
export function readWiring(code: string): Promise<Wiring> {
  const idle: Host = {
    call: () =>
      Promise.reject(new Error('Call the core inside a function, not while the file is loading.')),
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
        () => reject(new ModuleCodeError(`“${name}” took too long to answer.`)),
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

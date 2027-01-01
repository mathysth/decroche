/** Loaded modules, in the order they depend on each other. Read by the database and by the registry. */
import { orderModules } from './order.js';
import type { ServerModule } from './types.js';

/** Those from src/modules, found at startup */
let shipped: readonly ServerModule[] = [];
/** Those written in the application: they change while it is running */
let built: readonly ServerModule[] = [];
let delivered: ReadonlySet<string> = new Set();
let modules: readonly ServerModule[] = [];
/** Folders found but impossible to load: the application starts without them and says so in Settings → Modules */
const failures = new Map<string, string>();

const join = () => {
  const taken = new Set(shipped.map(({ manifest }) => manifest.id));
  // A module from src/modules can rely on a module written in the application, which only arrives afterwards
  modules = orderModules([
    ...shipped,
    ...built.filter(({ manifest }) => !taken.has(manifest.id)),
  ]).ordered;
};

export const registeredModules = (): readonly ServerModule[] => modules;
/** Made by the team; those we ship in the same format (`modules/`) are not */
export const isBuiltModule = (id: string): boolean =>
  !delivered.has(id) && built.some(({ manifest }) => manifest.id === id);
export const moduleFailures = (): ReadonlyMap<string, string> => failures;

export function setRegisteredModules(next: readonly ServerModule[]): void {
  shipped = next;
  join();
}
/** Replaces all the modules written in the application */
export function setBuiltModules(
  next: readonly ServerModule[],
  ours: ReadonlySet<string> = new Set(),
): void {
  built = next;
  delivered = ours;
  join();
}
export function setModuleFailure(id: string, message: string): void {
  failures.set(id, message);
}

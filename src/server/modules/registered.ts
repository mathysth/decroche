/** Modules chargés, dans l'ordre où ils dépendent les uns des autres. Lu par la base et par le registre. */
import { orderModules } from './order.js';
import type { ServerModule } from './types.js';

/** Ceux de src/modules, trouvés au démarrage */
let shipped: readonly ServerModule[] = [];
/** Ceux écrits dans l'application : ils changent pendant qu'elle tourne */
let built: readonly ServerModule[] = [];
let delivered: ReadonlySet<string> = new Set();
let modules: readonly ServerModule[] = [];
/** Dossiers trouvés mais impossibles à charger : l'application démarre sans eux et le dit dans Réglages → Modules */
const failures = new Map<string, string>();

const join = () => {
  const taken = new Set(shipped.map(({ manifest }) => manifest.id));
  // Un module de src/modules peut s'appuyer sur un module écrit dans l'application, qui n'arrive qu'ensuite
  modules = orderModules([
    ...shipped,
    ...built.filter(({ manifest }) => !taken.has(manifest.id)),
  ]).ordered;
};

export const registeredModules = (): readonly ServerModule[] => modules;
/** Fait par l'équipe ; ceux qu'on livre dans le même format (`modules/`) n'en sont pas */
export const isBuiltModule = (id: string): boolean =>
  !delivered.has(id) && built.some(({ manifest }) => manifest.id === id);
export const moduleFailures = (): ReadonlyMap<string, string> => failures;

export function setRegisteredModules(next: readonly ServerModule[]): void {
  shipped = next;
  join();
}
/** Remplace tous les modules écrits dans l'application */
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

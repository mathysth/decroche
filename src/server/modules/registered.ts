/** Modules chargés, dans l'ordre où ils dépendent les uns des autres. Sans import : lu par la base et par le registre. */
import type { ServerModule } from './types.js';

/** Ceux de src/modules, trouvés au démarrage */
let shipped: readonly ServerModule[] = [];
/** Ceux écrits dans l'application : ils changent pendant qu'elle tourne */
let built: readonly ServerModule[] = [];
let modules: readonly ServerModule[] = [];
/** Dossiers trouvés mais impossibles à charger : l'application démarre sans eux et le dit dans Réglages → Modules */
const failures = new Map<string, string>();

const join = () => {
  const taken = new Set(shipped.map(({ manifest }) => manifest.id));
  modules = [...shipped, ...built.filter(({ manifest }) => !taken.has(manifest.id))];
};

export const registeredModules = (): readonly ServerModule[] => modules;
export const isBuiltModule = (id: string): boolean =>
  built.some(({ manifest }) => manifest.id === id);
export const moduleFailures = (): ReadonlyMap<string, string> => failures;

export function setRegisteredModules(next: readonly ServerModule[]): void {
  shipped = next;
  join();
}
/** Remplace tous les modules écrits dans l'application */
export function setBuiltModules(next: readonly ServerModule[]): void {
  built = next;
  join();
}
export function setModuleFailure(id: string, message: string): void {
  failures.set(id, message);
}

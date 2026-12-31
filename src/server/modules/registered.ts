/** Modules chargés, dans l'ordre où ils dépendent les uns des autres. Sans import : lu par la base et par le registre. */
import type { ServerModule } from './types.js';

const modules: ServerModule[] = [];
/** Dossiers trouvés mais impossibles à charger : l'application démarre sans eux et le dit dans Réglages → Modules */
const failures = new Map<string, string>();

export const registeredModules = (): readonly ServerModule[] => modules;
export const moduleFailures = (): ReadonlyMap<string, string> => failures;

export function setRegisteredModules(next: readonly ServerModule[]): void {
  modules.splice(0, modules.length, ...next);
}
export function setModuleFailure(id: string, message: string): void {
  failures.set(id, message);
}

/** Ordre et vérifications des modules : fonctions pures, testées dans order.spec.ts */
import { isModuleId } from '../../shared/modules.js';

interface Dependent {
  manifest: { id: string; requires?: readonly string[] };
}

/** Un module après tous ceux dont il a besoin. Une boucle : écarté, avec la raison. Un appui absent : gardé, il
 * attend son retour (activeModules). */
export function orderModules<M extends Dependent>(
  modules: readonly M[],
): { ordered: M[]; rejected: { id: string; reason: string }[] } {
  const byId = new Map(modules.map((module) => [module.manifest.id, module]));
  const ordered: M[] = [];
  const rejected = new Map<string, string>();
  const state = new Map<string, 'visiting' | 'done'>();

  function visit(module: M): boolean {
    const { id, requires = [] } = module.manifest;
    if (rejected.has(id)) return false;
    if (state.get(id) === 'done') return true;
    if (state.get(id) === 'visiting') {
      rejected.set(id, 'Ces modules dépendent l’un de l’autre en boucle.');
      return false;
    }
    if (!isModuleId(id)) {
      rejected.set(id, `Identifiant de module invalide : ${id}`);
      return false;
    }
    state.set(id, 'visiting');
    for (const needed of requires) {
      const dependency = byId.get(needed);
      if (dependency && !visit(dependency)) {
        if (!rejected.has(id))
          rejected.set(id, `Il a besoin du module « ${needed} », qui ne se charge pas.`);
        return false;
      }
    }
    state.set(id, 'done');
    ordered.push(module);
    return true;
  }

  for (const module of modules) visit(module);
  return { ordered, rejected: [...rejected].map(([id, reason]) => ({ id, reason })) };
}

/** Modules à allumer avec celui-ci, le plus nécessaire d'abord */
export function neededBy(id: string, modules: readonly Dependent[]): string[] {
  const byId = new Map(modules.map(({ manifest }) => [manifest.id, manifest]));
  const found: string[] = [];
  const add = (current: string): void => {
    for (const needed of byId.get(current)?.requires ?? []) {
      if (found.includes(needed) || needed === id) continue;
      add(needed);
      found.push(needed);
    }
  };
  add(id);
  return found;
}

/** Modules qui s'arrêteraient sans celui-ci, le plus dépendant d'abord */
export function dependentsOf(id: string, modules: readonly Dependent[]): string[] {
  return modules
    .filter(({ manifest }) => manifest.id !== id && neededBy(manifest.id, modules).includes(id))
    .map(({ manifest }) => manifest.id)
    .reverse();
}

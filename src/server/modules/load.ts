/**
 * Trouve les modules livrés dans src/modules : un dossier avec `server/index.ts` suffit, rien n'est à inscrire ailleurs.
 * À appeler avant d'ouvrir la base, pour que leurs tables soient créées.
 */
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { linkProblem } from '../../shared/module-links.js';
import { tradeProblem } from '../../shared/trade.js';
import { orderModules } from './order.js';
import { setModuleFailure, setRegisteredModules } from './registered.js';
import { connectTrade } from './registry.js';
import type { ServerModule } from './types.js';

/** src/modules en développement, dist/modules une fois construit */
const FOLDER = new URL('../../modules/', import.meta.url);

let loading: Promise<void> | null = null;

export function loadModules(log?: (message: string) => void): Promise<void> {
  return (loading ??= load(log));
}

async function load(log: (message: string) => void = () => undefined): Promise<void> {
  const folder = fileURLToPath(FOLDER);
  const names = existsSync(folder)
    ? readdirSync(folder, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort()
    : [];
  const found: ServerModule[] = [];
  for (const name of names) {
    const entry = ['index.js', 'index.ts']
      .map((file) => new URL(`${name}/server/${file}`, FOLDER))
      .find((url) => existsSync(fileURLToPath(url)));
    // Un module peut n'avoir que des écrans
    if (!entry) continue;
    try {
      const { default: module } = (await import(entry.href)) as { default?: ServerModule };
      if (!module?.manifest) throw new Error('server/index.ts n’exporte pas de module');
      if (module.manifest.id !== name)
        throw new Error(`son identifiant (« ${module.manifest.id} ») n’est pas le nom du dossier`);
      const { leadKinds, recordFields } = module.manifest;
      const problem = tradeProblem({
        kinds: leadKinds ?? [],
        recordFields: [{ moduleId: name, name, fields: recordFields ?? [] }],
      });
      if (problem) throw new Error(problem);
      const badName = linkProblem(name, [
        ...(module.manifest.events ?? []).map((event) => event.name),
        ...Object.keys(module.services ?? {}),
      ]);
      if (badName) throw new Error(badName);
      found.push(module);
    } catch (error) {
      setModuleFailure(name, error instanceof Error ? error.message : String(error));
      console.error(`[decroche] Module « ${name} » ignoré`, error);
    }
  }
  const { ordered, rejected } = orderModules(found);
  for (const { id, reason } of rejected) {
    setModuleFailure(id, reason);
    log(`Module « ${id} » ignoré : ${reason}`);
  }
  setRegisteredModules(ordered);
  connectTrade();
  if (ordered.length) log(`Modules : ${ordered.map(({ manifest }) => manifest.id).join(', ')}`);
}

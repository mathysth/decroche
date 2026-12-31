/** Page Réglages → Modules : ce qui est installé, allumer, éteindre */
import {
  isModuleId,
  type LeadBlocksResponse,
  type ModuleInfo,
  type ModuleManifest,
} from '../../shared/modules.js';
import { ConflictError, NotFoundError } from '../lib/errors.js';
import { missingPermissions } from './remote-schema.js';
import { dependentsOf, neededBy } from './order.js';
import { apiKey } from '../services/secrets/index.js';
import { isBuiltModule, moduleFailures, registeredModules } from './registered.js';
import { activeModules, isModuleActive } from './registry.js';
import { blockProviders, remoteBlocks, remoteModules, runRemoteAction } from './remote.js';
import { moduleSettings } from './settings.js';
import { moduleRows, saveEnabled } from './state.js';

/** Ce qui lui manque pour s'allumer, ou null */
function absentOf({ requires = [] }: ModuleManifest): string | null {
  const known = new Set(registeredModules().map(({ manifest }) => manifest.id));
  const absent = requires.find((id) => !known.has(id));
  return absent ? `Il a besoin du module « ${absent} », qui n’est pas installé.` : null;
}

export function listModules(): ModuleInfo[] {
  const modules = registeredModules();
  const base = {
    author: null,
    always: false,
    error: null,
    url: null,
    permissions: [],
    pendingPermissions: [],
    settings: [],
    values: {},
    uses: [],
  };
  return [
    ...modules.map(({ manifest }) => ({
      ...base,
      id: manifest.id,
      name: manifest.name,
      description: manifest.description,
      version: manifest.version,
      author: manifest.author ?? null,
      source: isBuiltModule(manifest.id) ? ('built' as const) : ('code' as const),
      enabled: isModuleActive(manifest.id),
      always: manifest.always === true,
      requires: neededBy(manifest.id, modules),
      requiredBy: dependentsOf(manifest.id, modules).filter(isModuleActive),
      uses: (manifest.uses ?? []).filter((id) => modules.some((other) => other.manifest.id === id)),
      error: absentOf(manifest),
      missingEnv: (manifest.env ?? []).filter(({ name, required }) => required && !apiKey(name)),
      settings: [...(manifest.settings ?? [])],
      values: moduleSettings(manifest.id),
    })),
    ...[...moduleFailures()].map(([id, error]) => ({
      ...base,
      id,
      name: id,
      description: '',
      version: '',
      source: 'code' as const,
      enabled: false,
      requires: [],
      requiredBy: [],
      missingEnv: [],
      error,
    })),
    ...remoteModules().map(({ row, manifest, permissions }) => ({
      ...base,
      id: row.id,
      name: manifest.name,
      description: manifest.description,
      version: manifest.version,
      author: manifest.author ?? null,
      source: 'remote' as const,
      enabled: row.enabled === 1,
      requires: [],
      requiredBy: [],
      missingEnv: [],
      url: row.url,
      permissions,
      pendingPermissions: missingPermissions(manifest, permissions),
    })),
  ];
}

/**
 * Allumer un module allume ceux dont il a besoin. L'éteindre demande d'éteindre d'abord ceux qui s'appuient dessus : on
 * n'arrête jamais autre chose que ce qui est demandé.
 */
export function setModuleEnabled(id: string, enabled: boolean, log: (text: string) => void): void {
  if (remoteModules().some(({ row }) => row.id === id)) {
    saveEnabled(id, enabled);
    return;
  }
  const modules = registeredModules();
  if (!modules.some(({ manifest }) => manifest.id === id))
    throw new NotFoundError('Module introuvable');
  if (!enabled) {
    if (modules.find(({ manifest }) => manifest.id === id)!.manifest.always)
      throw new ConflictError('Ce module fait partie de l’application : il ne s’éteint pas.');
    const [dependent] = dependentsOf(id, modules).filter(isModuleActive);
    if (dependent) {
      const { name } = modules.find(({ manifest }) => manifest.id === dependent)!.manifest;
      throw new ConflictError(`« ${name} » a besoin de ce module : éteins-le d’abord.`);
    }
    saveEnabled(id, false);
    return;
  }
  const before = new Set(activeModules().map(({ manifest }) => manifest.id));
  for (const needed of [...neededBy(id, modules), id]) saveEnabled(needed, true);
  for (const module of activeModules()) if (!before.has(module.manifest.id)) module.start?.(log);
}

/** Un identifiant qu'aucun module, d'ici ou distant, n'a pris */
export const isModuleIdFree = (id: string): boolean =>
  isModuleId(id) &&
  !moduleRows().has(id) &&
  !registeredModules().some(({ manifest }) => manifest.id === id);

export const hasBlockProviders = (): boolean =>
  blockProviders().length > 0 || activeModules().some(({ lead }) => lead?.blocks);

export async function leadBlocks(leadId: number): Promise<LeadBlocksResponse> {
  const providers = [
    ...activeModules().flatMap(({ manifest, lead }) =>
      lead?.blocks
        ? [{ moduleId: manifest.id, name: manifest.name, read: async () => lead.blocks!(leadId) }]
        : [],
    ),
    ...blockProviders().map((module) => ({
      moduleId: module.row.id,
      name: module.manifest.name,
      read: () => remoteBlocks(module, leadId),
    })),
  ];
  const response: LeadBlocksResponse = { blocks: [], errors: [] };
  const answers = await Promise.allSettled(providers.map(({ read }) => read()));
  for (const [index, answer] of answers.entries()) {
    const { moduleId, name } = providers[index]!;
    if (answer.status === 'fulfilled')
      response.blocks.push(...answer.value.map((block) => ({ ...block, moduleId })));
    else
      response.errors.push({
        moduleId,
        name,
        message: answer.reason instanceof Error ? answer.reason.message : String(answer.reason),
      });
  }
  return response;
}

export async function runBlockAction(id: string, leadId: number, action: string): Promise<void> {
  const module = activeModules().find(({ manifest }) => manifest.id === id);
  if (!module) return runRemoteAction(id, leadId, action);
  if (!module.lead?.runAction) throw new NotFoundError('Action introuvable');
  await module.lead.runAction(leadId, action);
}

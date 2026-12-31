/**
 * Modules distants : un service web, dans n'importe quel langage, qui reçoit ce qui se passe et renvoie des
 * blocs à afficher. Chaque appel est signé, court et borné. En ligne : HTTPS et adresse publique obligatoires, pour qu'un
 * module ne serve pas à atteindre le réseau du serveur. En local, l'adresse de sa machine est permise pour développer.
 */
import { randomBytes } from 'node:crypto';
import { Agent, fetch, type Response } from 'undici';
import type { z } from 'zod';

import type { ModuleEvent } from '../../shared/module-links.js';
import type {
  LeadBlock,
  LeadSupplyQuery,
  ModulePermission,
  RemoteLead,
  SuppliedLead,
} from '../../shared/modules.js';
import { config, isExposed } from '../config.js';
import { getLeadRow, leadRecord } from '../db/leads.js';
import { statusLabel } from '../db/statuses.js';
import { AppError, ConflictError, NotFoundError } from '../lib/errors.js';
import { readLimited } from '../services/scraper/fetcher.js';
import { assertPublicUrl, publicLookup } from '../services/scraper/url-safety.js';
import { registeredModules } from './registered.js';
import {
  LeadBlocksSchema,
  missingPermissions,
  RemoteManifestSchema,
  SIGNATURE_HEADER,
  signRequest,
  SuppliedLeadsSchema,
  TIMESTAMP_HEADER,
  type RemoteManifest,
} from './remote-schema.js';
import { deleteRemote, moduleRows, saveRemote, updateRemote, type ModuleRow } from './state.js';

const TIMEOUT_MS = 5_000;
const MAX_BYTES = 256 * 1024;
/** Chercher des clients prend plus de temps que remplir un bloc, et répond plus long */
const SUPPLY_LIMITS = { timeoutMs: 20_000, maxBytes: 1024 * 1024 };
const publicOnly = new Agent({ connect: { lookup: publicLookup } });
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export interface RemoteModule {
  row: ModuleRow;
  manifest: RemoteManifest;
  /** Acceptés par un administrateur et toujours demandés */
  permissions: ModulePermission[];
}

/** Adresse de base sans barre finale ; lève si elle n'est pas permise ici */
async function baseUrl(raw: string): Promise<{ base: string; local: boolean }> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new AppError('Cette adresse n’est pas valable.');
  }
  if (url.search || url.hash) throw new AppError('Donne l’adresse sans « ? » ni « # ».');
  const base = url.href.replace(/\/+$/, '');
  if (!isExposed(config) && LOCAL_HOSTS.has(url.hostname) && /^https?:$/.test(url.protocol))
    return { base, local: true };
  if (url.protocol !== 'https:') throw new AppError('L’adresse doit commencer par https://');
  await assertPublicUrl(base);
  return { base, local: false };
}

async function call<S extends z.ZodType>(
  target: { url: string; secret?: string | null; name: string },
  request: { method: 'GET' | 'POST'; path: string; body?: unknown },
  schema: S | null,
  { timeoutMs, maxBytes } = { timeoutMs: TIMEOUT_MS, maxBytes: MAX_BYTES },
): Promise<z.infer<S>> {
  const { base, local } = await baseUrl(target.url);
  const body = request.body === undefined ? '' : JSON.stringify(request.body);
  const timestamp = String(Math.floor(Date.now() / 1000));
  let response: Response;
  let text: string;
  try {
    response = await fetch(`${base}${request.path}`, {
      method: request.method,
      ...(body ? { body } : {}),
      // Une redirection emmènerait les données d'un client ailleurs que là où elles ont été autorisées
      redirect: 'error',
      ...(local ? {} : { dispatcher: publicOnly }),
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        accept: 'application/json',
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(target.secret
          ? {
              [TIMESTAMP_HEADER]: timestamp,
              [SIGNATURE_HEADER]: signRequest(target.secret, {
                timestamp,
                path: request.path,
                body,
              }),
            }
          : {}),
      },
    });
    text = (await readLimited(response, maxBytes)).toString('utf8');
  } catch {
    throw new AppError(`Le module « ${target.name} » ne répond pas.`, 502);
  }
  if (!response.ok)
    throw new AppError(
      `Le module « ${target.name} » a répondu une erreur (HTTP ${response.status}).`,
      502,
    );
  if (!schema) return undefined as z.infer<S>;
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const [issue] = parsed.error.issues;
    throw new AppError(
      `Réponse inattendue du module « ${target.name} » : ${issue?.path.join('.') || 'corps'} ${issue?.message ?? ''}`,
      502,
    );
  }
  return parsed.data;
}

/* ---- Ajouter, mettre à jour, retirer ---------------------------------------------------------------------------------- */

export async function previewRemote(
  url: string,
): Promise<{ url: string; manifest: RemoteManifest }> {
  const { base } = await baseUrl(url);
  const manifest = await call(
    { url: base, name: new URL(base).host },
    { method: 'GET', path: '/manifest' },
    RemoteManifestSchema,
  );
  return { url: base, manifest };
}

/** Le secret n'est rendu qu'ici : il se colle dans la configuration du module, puis on l'allume */
export async function addRemote(
  url: string,
  accepted: readonly ModulePermission[],
): Promise<{ id: string; secret: string }> {
  const { url: base, manifest } = await previewRemote(url);
  const { id } = manifest;
  if (moduleRows().has(id) || registeredModules().some((module) => module.manifest.id === id))
    throw new ConflictError(`Un module « ${id} » est déjà installé.`);
  // Le module a changé entre la demande et l'accord : on ne donne pas ce qui n'a pas été montré
  if (missingPermissions(manifest, accepted).length)
    throw new ConflictError('Ce module demande maintenant d’autres droits : relis-les.');
  const secret = randomBytes(32).toString('base64url');
  saveRemote({ url: base, secret, manifest, permissions: manifest.permissions });
  return { id, secret };
}

export async function refreshRemote(id: string): Promise<void> {
  const { row } = remoteModule(id);
  const { manifest } = await previewRemote(row.url!);
  if (manifest.id !== id)
    throw new ConflictError(
      `Cette adresse répond maintenant pour un autre module (${manifest.id}).`,
    );
  updateRemote(id, { manifest });
}

export function acceptPermissions(id: string, accepted: readonly ModulePermission[]): void {
  const { manifest } = remoteModule(id);
  updateRemote(id, { permissions: manifest.permissions.filter((item) => accepted.includes(item)) });
}

export function renewSecret(id: string): string {
  remoteModule(id);
  const secret = randomBytes(32).toString('base64url');
  updateRemote(id, { secret });
  return secret;
}

export function removeRemote(id: string): void {
  remoteModule(id);
  deleteRemote(id);
}

/* ---- Lire ------------------------------------------------------------------------------------------------------------ */

export function remoteModules(): RemoteModule[] {
  return [...moduleRows().values()].flatMap((row) => {
    if (row.source !== 'remote') return [];
    const manifest = RemoteManifestSchema.safeParse(JSON.parse(row.manifest_json ?? 'null'));
    if (!manifest.success) return [];
    const accepted = JSON.parse(row.permissions_json ?? '[]') as ModulePermission[];
    return [
      {
        row,
        manifest: manifest.data,
        permissions: manifest.data.permissions.filter((item) => accepted.includes(item)),
      },
    ];
  });
}

export function remoteModule(id: string): RemoteModule {
  const found = remoteModules().find(({ row }) => row.id === id);
  if (!found) throw new NotFoundError('Module introuvable');
  return found;
}

const allowed = (permission: ModulePermission): RemoteModule[] =>
  remoteModules().filter(
    ({ row, permissions }) => row.enabled === 1 && permissions.includes(permission),
  );

/** Seulement ce que ses droits lui donnent */
function remoteLead(leadId: number, permissions: readonly ModulePermission[]): RemoteLead | null {
  if (!permissions.includes('lead:read')) return null;
  const row = getLeadRow(leadId);
  const record = leadRecord(row);
  const unique = (values: (string | null | undefined)[]) => [
    ...new Set(values.filter((value): value is string => !!value)),
  ];
  return {
    id: leadId,
    name: row.name ?? record?.name ?? null,
    city: row.city ?? record?.city ?? null,
    website: row.website,
    status: statusLabel(row.status),
    ...(permissions.includes('lead:contact')
      ? {
          emails: unique([row.email, ...(record?.emails ?? [])]),
          phones: unique([row.phone, ...(record?.phones ?? [])]),
          contactName: record?.contactName ?? null,
        }
      : {}),
  };
}

const targetOf = ({ row, manifest }: RemoteModule) => ({
  url: row.url!,
  secret: row.secret,
  name: manifest.name,
});

export const blockProviders = (): RemoteModule[] => allowed('lead:blocks');

export async function remoteBlocks(module: RemoteModule, leadId: number): Promise<LeadBlock[]> {
  const { blocks } = await call(
    targetOf(module),
    {
      method: 'POST',
      path: '/lead/blocks',
      body: { leadId, lead: remoteLead(leadId, module.permissions) },
    },
    LeadBlocksSchema,
  );
  return blocks;
}

export async function runRemoteAction(id: string, leadId: number, action: string): Promise<void> {
  const module = blockProviders().find(({ row }) => row.id === id);
  if (!module) throw new NotFoundError('Ce module est éteint.');
  await call(
    targetOf(module),
    {
      method: 'POST',
      path: '/lead/action',
      body: { leadId, action, lead: remoteLead(leadId, module.permissions) },
    },
    null,
  );
}

/** Modules distants allumés qui apportent de nouveaux clients */
export const leadSuppliers = (): { id: string; name: string }[] =>
  allowed('leads:supply').map(({ row, manifest }) => ({ id: row.id, name: manifest.name }));

export async function askSupplier(id: string, query: LeadSupplyQuery): Promise<SuppliedLead[]> {
  const module = allowed('leads:supply').find(({ row }) => row.id === id);
  if (!module) throw new NotFoundError('Ce module est éteint.');
  const { records } = await call(
    targetOf(module),
    { method: 'POST', path: '/leads/search', body: query },
    SuppliedLeadsSchema,
    SUPPLY_LIMITS,
  );
  return records;
}

/** Sans nouvel essai : un module qui a manqué un événement relit le client quand il en a besoin */
export async function notifyRemotes(event: ModuleEvent): Promise<void> {
  await Promise.all(
    allowed('events').map(async (module) => {
      try {
        let lead: RemoteLead | null = null;
        try {
          if (event.leadId !== null) lead = remoteLead(event.leadId, module.permissions);
        } catch (error) {
          // Supprimé : l'événement part quand même, sans le client
          if (!(error instanceof NotFoundError)) throw error;
        }
        await call(
          targetOf(module),
          { method: 'POST', path: '/events', body: { ...event, lead } },
          null,
        );
      } catch (error) {
        console.warn(
          `[decroche] ${event.name} non reçu par « ${module.row.id} » : ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }),
  );
}

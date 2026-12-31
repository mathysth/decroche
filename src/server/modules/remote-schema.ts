/**
 * Ce qu'on accepte d'un module distant : tout est vérifié et borné, rien n'est affiché autrement qu'en texte ou
 * en lien http(s). Fonctions pures, testées dans remote-schema.spec.ts.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

import { z } from 'zod';

import {
  BLOCK_TONES,
  isModuleId,
  MODULE_PERMISSIONS,
  type LeadBlock,
  type ModuleManifest,
  type ModulePermission,
} from '../../shared/modules.js';
import { safeUrl } from '../../shared/safe-url.js';

const Text = (max: number) => z.string().trim().min(1).max(max);

export const RemoteManifestSchema = z.object({
  id: z.string().refine(isModuleId, 'minuscules, chiffres et tirets'),
  name: Text(60),
  description: Text(300),
  version: Text(30),
  author: Text(80).optional(),
  permissions: z.array(z.enum(MODULE_PERMISSIONS)).max(MODULE_PERMISSIONS.length).default([]),
});
export type RemoteManifest = z.infer<typeof RemoteManifestSchema>;

const Item = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: Text(1000) }),
  z.object({ type: z.literal('field'), label: Text(80), value: Text(500) }),
  z.object({ type: z.literal('badge'), text: Text(60), tone: z.enum(BLOCK_TONES).optional() }),
  z.object({
    type: z.literal('link'),
    label: Text(120),
    url: z
      .string()
      .max(2000)
      .refine((url) => safeUrl(url) !== null, 'adresse http(s) attendue'),
  }),
]);
const ACTION_ID = /^[\w-]{1,60}$/;

export const LeadBlocksSchema = z.object({
  blocks: z
    .array(
      z.object({
        id: z.string().regex(ACTION_ID),
        title: Text(80),
        items: z.array(Item).max(30),
        actions: z
          .array(
            z.object({
              id: z.string().regex(ACTION_ID),
              label: Text(60),
              confirm: Text(300).optional(),
            }),
          )
          .max(5)
          .optional(),
      }),
    )
    .max(5),
}) satisfies z.ZodType<{ blocks: LeadBlock[] }>;

/** Droits demandés et pas encore acceptés */
export const missingPermissions = (
  manifest: Pick<RemoteManifest, 'permissions'>,
  accepted: readonly ModulePermission[],
): ModulePermission[] => manifest.permissions.filter((item) => !accepted.includes(item));

export const toManifest = ({ permissions: _, ...manifest }: RemoteManifest): ModuleManifest =>
  manifest;

/* ---- Signature ------------------------------------------------------------------------------------------------------ */

export const SIGNATURE_HEADER = 'x-decroche-signature';
export const TIMESTAMP_HEADER = 'x-decroche-timestamp';

/** L'adresse et l'heure sont signées aussi : un appel recopié ne sert ni ailleurs, ni plus tard */
export function signRequest(
  secret: string,
  request: { timestamp: string; path: string; body: string },
): string {
  const text = `${request.timestamp}.${request.path}.${request.body}`;
  return `sha256=${createHmac('sha256', secret).update(text).digest('hex')}`;
}

/** Côté module : la même vérification, à recopier dans n'importe quel langage (docs/modules/remote.md) */
export function verifySignature(
  secret: string,
  request: { timestamp: string; path: string; body: string },
  signature: string,
  now = Date.now(),
): boolean {
  if (Math.abs(now / 1000 - Number(request.timestamp)) > 300) return false;
  const expected = Buffer.from(signRequest(secret, request));
  const received = Buffer.from(signature);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

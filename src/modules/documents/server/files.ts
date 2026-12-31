/**
 * Le contenu des documents, dans un S3 à part : la base ne garde que leur nom et leur clé. Le bucket est privé, on ne lit
 * un document qu'à travers l'application, qui vérifie le compte.
 */
import { randomUUID } from 'node:crypto';

import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

import { NotFoundError, StateError } from '../../../sdk/server.js';
import { env } from './env.js';

let client: S3Client | null = null;
/** Lu au premier fichier : sans stockage, le reste de l'application marche */
function storage(): S3Client {
  const { accessKeyId, secretAccessKey } = env;
  if (!env.bucket || !accessKeyId || !secretAccessKey)
    throw new StateError('Le stockage des documents n’est pas branché. Voir Réglages, Modules.');
  client ??= new S3Client({
    region: env.region,
    endpoint: env.endpoint,
    forcePathStyle: env.forcePathStyle,
    credentials: { accessKeyId, secretAccessKey },
    // Les sommes de contrôle récentes d'AWS ne sont pas comprises par tous les S3
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
  return client;
}

const named = (error: unknown, ...names: string[]): boolean =>
  error instanceof Error && names.includes(error.name);

/** L'adresse et la clé restent dans le journal du serveur, jamais à l'écran */
async function reach<T>(work: (s3: S3Client) => Promise<T>): Promise<T> {
  const s3 = storage();
  try {
    return await work(s3);
  } catch (error) {
    if (named(error, 'NoSuchKey'))
      throw new NotFoundError('Ce fichier n’est plus dans le stockage.');
    console.error('[documents] Stockage :', error instanceof Error ? error.message : error);
    throw new StateError('Le stockage des documents ne répond pas. Réessaie dans un instant.');
  }
}

/** Renvoie sa clé, à garder pour le relire */
export async function putFile(content: Buffer): Promise<string> {
  const key = `documents/${randomUUID()}`;
  const put = new PutObjectCommand({
    Bucket: env.bucket,
    Key: key,
    Body: content,
    ContentType: 'application/octet-stream',
  });
  await reach(async (s3) => {
    try {
      await s3.send(put);
    } catch (error) {
      if (!named(error, 'NoSuchBucket')) throw error;
      // Premier document : un stockage neuf n'a pas encore son bucket
      await s3.send(new CreateBucketCommand({ Bucket: env.bucket }));
      await s3.send(put);
    }
  });
  return key;
}

export const readFile = (key: string): Promise<Uint8Array> =>
  reach(async (s3) => {
    const { Body } = await s3.send(new GetObjectCommand({ Bucket: env.bucket, Key: key }));
    return Body!.transformToByteArray();
  });

/** Un fichier déjà absent n'est pas une erreur */
export const removeFile = (key: string): Promise<void> =>
  reach(async (s3) => {
    await s3.send(new DeleteObjectCommand({ Bucket: env.bucket, Key: key }));
  });

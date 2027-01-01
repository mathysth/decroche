/**
 * The content of uploaded files: in S3 if there is one, otherwise in a folder next to the database. The key says where
 * it is, so plugging in or removing S3 loses nothing of what is already stored. It is only read through the
 * application.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

import { config } from '../../config.js';
import { NotFoundError, StateError } from '../../lib/errors.js';

const GONE = 'Ce fichier n’est plus dans le stockage.';
const named = (error: unknown, name: string): boolean =>
  error instanceof Error && error.name === name;

/** The address and the key stay in the server log, never on screen */
function unreachable(error: unknown): never {
  console.error(
    '[decroche] Stockage des fichiers :',
    error instanceof Error ? error.message : error,
  );
  throw new StateError('Le stockage des fichiers ne répond pas. Réessaie dans un instant.');
}

/* ---- Next to the database ------------------------------------------------------------------------------------------- */

const disk = {
  async put(key: string, content: Buffer): Promise<void> {
    const path = join(config.dataDir, key);
    try {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await writeFile(path, content, { flag: 'wx', mode: 0o600 });
    } catch (error) {
      await rm(path, { force: true }).catch(() => undefined);
      unreachable(error);
    }
  },
  async read(key: string): Promise<Buffer> {
    return readFile(join(config.dataDir, key)).catch((error: unknown) => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new NotFoundError(GONE);
      return unreachable(error);
    });
  },
  async remove(key: string): Promise<void> {
    await rm(join(config.dataDir, key), { force: true }).catch(unreachable);
  },
};

/* ---- In an S3 ------------------------------------------------------------------------------------------------------- */

let client: S3Client | null = null;
async function reach<T>(work: (s3: S3Client, Bucket: string) => Promise<T>): Promise<T> {
  const { bucket, accessKeyId, secretAccessKey, ...options } = config.filesS3 ?? {};
  if (!bucket || !accessKeyId || !secretAccessKey)
    throw new StateError(
      'Le stockage des fichiers n’est pas branché : il manque des variables DOCUMENTS_S3_ sur le serveur.',
    );
  client ??= new S3Client({
    ...options,
    credentials: { accessKeyId, secretAccessKey },
    // AWS's recent checksums are not understood by every S3
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
  try {
    return await work(client, bucket);
  } catch (error) {
    if (named(error, 'NoSuchKey')) throw new NotFoundError(GONE);
    return unreachable(error);
  }
}

const s3: typeof disk = {
  put: (Key, Body) =>
    reach(async (storage, Bucket) => {
      const put = new PutObjectCommand({
        Bucket,
        Key,
        Body,
        ContentType: 'application/octet-stream',
      });
      try {
        await storage.send(put);
      } catch (error) {
        if (!named(error, 'NoSuchBucket')) throw error;
        // First file: a new storage does not have its bucket yet
        await storage.send(new CreateBucketCommand({ Bucket }));
        await storage.send(put);
      }
    }),
  read: (Key) =>
    reach(async (storage, Bucket) => {
      const { Body } = await storage.send(new GetObjectCommand({ Bucket, Key }));
      return Buffer.from(await Body!.transformToByteArray());
    }),
  // A file that is already gone is not an error
  remove: (Key) =>
    reach(async (storage, Bucket) => {
      await storage.send(new DeleteObjectCommand({ Bucket, Key }));
    }),
};

/* ---- Depending on the key ------------------------------------------------------------------------------------------- */

/** A randomly drawn name: the file's name never goes into it */
const KEY = /^(files|documents)\/[0-9a-f-]{36}$/;
/** Checked again before serving: a restored database comes from elsewhere, and a key must not lead to another file */
function storageOf(key: string): typeof disk {
  const folder = KEY.exec(key)?.[1];
  if (!folder) throw new NotFoundError(GONE);
  return folder === 'files' ? disk : s3;
}

/** Returns its key, to keep in order to read it back */
export async function putContent(content: Buffer): Promise<string> {
  const key = `${config.filesS3 ? 'documents' : 'files'}/${randomUUID()}`;
  await storageOf(key).put(key, content);
  return key;
}
export const readContent = async (key: string): Promise<Buffer> => storageOf(key).read(key);
export const removeContent = async (key: string): Promise<void> => storageOf(key).remove(key);

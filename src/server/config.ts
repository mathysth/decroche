import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { z } from 'zod';

import { storedEncryptionKey } from './services/secrets/encryption-key.js';

/** Project root (src/server/config.ts or dist/server/config.js → ../..) */
export const PACKAGE_ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '../..');
/**
 * Data folder outside the repo: the same database whichever copy is run (main or branch). Its `.env` config is read
 * there too (`dev:server` and `start` scripts).
 */
export const DEFAULT_DATA_DIR = resolve(homedir(), '.decroche');

const optionalString = z
  .string()
  .optional()
  .transform((value) => (value && value.trim() !== '' ? value.trim() : undefined));

/** Optional number written in the .env (empty → undefined) */
const optionalNumber = (check: (value: number) => boolean) =>
  optionalString
    .refine(
      (value) => value === undefined || (Number.isFinite(Number(value)) && check(Number(value))),
      {
        message: 'nombre invalide',
      },
    )
    .transform((value) => (value === undefined ? undefined : Number(value)));

const EnvSchema = z.object({
  /** First administrator account, created at startup if the database has no account */
  ADMIN_EMAIL: optionalString,
  ADMIN_PASSWORD: optionalString,
  ADMIN_NAME: optionalString,
  /** Behind Caddy: X-Forwarded-For carries the visitor's real IP (limit on password attempts) */
  TRUST_PROXY: optionalString,
  /** Name shown as sender in the email preview */
  SENDER_NAME: optionalString,
  MONTHLY_BUDGET_USD: optionalNumber((n) => n > 0),
  /** Old name, in euros: converted with USD_TO_EUR if MONTHLY_BUDGET_USD is missing */
  MONTHLY_BUDGET_EUR: optionalNumber((n) => n > 0),
  USD_TO_EUR: optionalNumber((n) => n > 0),
  DATA_DIR: optionalString,
  PORT: optionalNumber((n) => Number.isInteger(n) && n >= 1 && n <= 65535),
  HOST: optionalString,
  ALLOWED_HOSTS: optionalString,
  EXTRACTION_MODEL: optionalString,
  WRITING_MODEL: optionalString,
  DISCOVERY_MODEL: optionalString,
  DISCOVERY_VERIFY_MODEL: optionalString,
  DISCOVERY_MAX_USD_PER_SEARCH: optionalNumber((n) => n > 0),
  /** Old name, in euros: converted with USD_TO_EUR if DISCOVERY_MAX_USD_PER_SEARCH is missing */
  DISCOVERY_MAX_EUR_PER_SEARCH: optionalNumber((n) => n > 0),
  NODE_ENV: optionalString,
  /** Chromium or Chrome to use for PDFs and images, if Playwright's is not installed */
  CHROMIUM_PATH: optionalString,
  /** AES-256 key (64 hexadecimal characters) that encrypts the passwords of sending mailboxes */
  ENCRYPTION_KEY: optionalString,
  /** Old name of ENCRYPTION_KEY */
  MAILBOX_ENCRYPTION_KEY: optionalString,
  /** Where the contents of uploaded files go; without them, in a folder next to the database (services/files) */
  DOCUMENTS_S3_ENDPOINT: optionalString,
  DOCUMENTS_S3_REGION: optionalString,
  DOCUMENTS_S3_BUCKET: optionalString,
  DOCUMENTS_S3_ACCESS_KEY_ID: optionalString,
  DOCUMENTS_S3_SECRET_ACCESS_KEY: optionalString,
  DOCUMENTS_S3_FORCE_PATH_STYLE: optionalString,
});

export interface AppConfig {
  /** First administrator created at startup when the database has no account */
  bootstrapAdmin: {
    email: string | undefined;
    password: string | undefined;
    name: string | undefined;
  };
  trustProxy: boolean;
  /** Session cookie marked Secure: behind Caddy (HTTPS) or in production */
  secureCookies: boolean;
  /** Sender shown in the email preview */
  senderName: string | undefined;
  /** Initial value of the month's Claude budget, in dollars */
  monthlyBudgetUsd: number;
  usdToEur: number;
  dataDir: string;
  port: number;
  host: string;
  /** Accepted values for the Host header (protection against DNS rebinding) */
  allowedHosts: string[];
  extractionModel: string;
  writingModel: string;
  /** Lead search: planning and discovery with web search */
  discoveryModel: string;
  /** Checking the criteria and enriching each candidate */
  discoveryVerifyModel: string;
  /** Default cap on a search's spending (tokens and web searches), in dollars */
  discoveryMaxUsdPerSearch: number;
  production: boolean;
  /** Forced Chromium executable */
  chromiumPath: string | undefined;
  /** Encryption key for secrets kept in the database; without a variable, the one created next to the database */
  mailboxEncryptionKey: string | undefined;
  /** The S3 for uploaded files; undefined: they are in `dataDir` */
  filesS3: S3Config | undefined;
}
export interface S3Config {
  /** Empty: AWS */
  endpoint: string | undefined;
  region: string;
  bucket: string;
  accessKeyId: string | undefined;
  secretAccessKey: string | undefined;
  forcePathStyle: boolean;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Configuration invalide (.env) : ${fields}`);
  }
  const e = parsed.data;
  const port = e.PORT ?? 4310;
  const usdToEur = e.USD_TO_EUR ?? 0.92;
  const round2 = (value: number) => Math.round(value * 100) / 100;
  const fromEur = (eur: number | undefined) =>
    eur === undefined ? undefined : round2(eur / usdToEur);
  return {
    bootstrapAdmin: {
      email: e.ADMIN_EMAIL,
      password: e.ADMIN_PASSWORD,
      name: e.ADMIN_NAME,
    },
    trustProxy: e.TRUST_PROXY === 'true' || e.TRUST_PROXY === '1',
    secureCookies: e.TRUST_PROXY === 'true' || e.TRUST_PROXY === '1' || e.NODE_ENV === 'production',
    senderName: e.SENDER_NAME,
    monthlyBudgetUsd: e.MONTHLY_BUDGET_USD ?? fromEur(e.MONTHLY_BUDGET_EUR) ?? 50,
    usdToEur,
    dataDir: resolve(e.DATA_DIR ?? DEFAULT_DATA_DIR),
    port,
    host: e.HOST ?? '127.0.0.1',
    allowedHosts: (e.ALLOWED_HOSTS ?? `localhost,127.0.0.1,[::1]`)
      .split(',')
      .map((host) => host.trim().toLowerCase())
      .filter(Boolean),
    extractionModel: e.EXTRACTION_MODEL ?? 'claude-haiku-5-5',
    writingModel: e.WRITING_MODEL ?? 'claude-sonnet-5-5',
    discoveryModel: e.DISCOVERY_MODEL ?? 'claude-opus-5-5',
    discoveryVerifyModel: e.DISCOVERY_VERIFY_MODEL ?? 'claude-sonnet-5-5',
    discoveryMaxUsdPerSearch:
      e.DISCOVERY_MAX_USD_PER_SEARCH ?? fromEur(e.DISCOVERY_MAX_EUR_PER_SEARCH) ?? 5,
    production: e.NODE_ENV === 'production',
    chromiumPath: e.CHROMIUM_PATH,
    mailboxEncryptionKey: e.ENCRYPTION_KEY ?? e.MAILBOX_ENCRYPTION_KEY,
    filesS3: e.DOCUMENTS_S3_BUCKET
      ? {
          endpoint: e.DOCUMENTS_S3_ENDPOINT,
          region: e.DOCUMENTS_S3_REGION ?? 'auto',
          bucket: e.DOCUMENTS_S3_BUCKET,
          accessKeyId: e.DOCUMENTS_S3_ACCESS_KEY_ID,
          secretAccessKey: e.DOCUMENTS_S3_SECRET_ACCESS_KEY,
          forcePathStyle: e.DOCUMENTS_S3_FORCE_PATH_STYLE === 'true',
        }
      : undefined,
  };
}

const loaded = loadConfig();
export const config: AppConfig = {
  ...loaded,
  // Read only when needed: importing this file writes nothing to disk
  get mailboxEncryptionKey() {
    return loaded.mailboxEncryptionKey ?? storedEncryptionKey(loaded.dataDir);
  },
};

/**
 * Tool reachable from somewhere other than this machine (production, or server outside 127.0.0.1): accounts required
 */
export function isExposed(appConfig: Pick<AppConfig, 'production' | 'host'>): boolean {
  return appConfig.production || !['127.0.0.1', 'localhost', '::1'].includes(appConfig.host);
}

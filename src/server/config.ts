import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { z } from 'zod';

import { storedEncryptionKey } from './services/secrets/encryption-key.js';

/** Racine du projet (src/server/config.ts ou dist/server/config.js → ../..) */
export const PACKAGE_ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '../..');
/**
 * Dossier des données hors du repo : la même base quelle que soit la copie lancée (main ou branche). Sa config
 * `.env` y est lue aussi (scripts `dev:server` et `start`).
 */
export const DEFAULT_DATA_DIR = resolve(homedir(), '.decroche');

const optionalString = z
  .string()
  .optional()
  .transform((value) => (value && value.trim() !== '' ? value.trim() : undefined));

/** Nombre facultatif écrit dans le .env (vide → undefined) */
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
  /** Premier compte administrateur, créé au démarrage si la base n'a aucun compte */
  ADMIN_EMAIL: optionalString,
  ADMIN_PASSWORD: optionalString,
  ADMIN_NAME: optionalString,
  /** Derrière Caddy : X-Forwarded-For porte l'IP réelle du visiteur (limite des essais de mot de passe) */
  TRUST_PROXY: optionalString,
  /** Nom affiché comme expéditeur dans l'aperçu des e-mails */
  SENDER_NAME: optionalString,
  MONTHLY_BUDGET_USD: optionalNumber((n) => n > 0),
  /** Ancien nom, en euros : converti avec USD_TO_EUR si MONTHLY_BUDGET_USD est absent */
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
  /** Ancien nom, en euros : converti avec USD_TO_EUR si DISCOVERY_MAX_USD_PER_SEARCH est absent */
  DISCOVERY_MAX_EUR_PER_SEARCH: optionalNumber((n) => n > 0),
  NODE_ENV: optionalString,
  /** Chromium ou Chrome à utiliser pour les PDF et les images, si celui de Playwright n'est pas installé */
  CHROMIUM_PATH: optionalString,
  /** Clé AES-256 (64 caractères hexadécimaux) qui chiffre les mots de passe des boîtes d'envoi */
  ENCRYPTION_KEY: optionalString,
  /** Ancien nom de ENCRYPTION_KEY */
  MAILBOX_ENCRYPTION_KEY: optionalString,
  /** Où va le contenu des fichiers déposés ; sans elles, dans un dossier à côté de la base (services/files) */
  DOCUMENTS_S3_ENDPOINT: optionalString,
  DOCUMENTS_S3_REGION: optionalString,
  DOCUMENTS_S3_BUCKET: optionalString,
  DOCUMENTS_S3_ACCESS_KEY_ID: optionalString,
  DOCUMENTS_S3_SECRET_ACCESS_KEY: optionalString,
  DOCUMENTS_S3_FORCE_PATH_STYLE: optionalString,
});

export interface AppConfig {
  /** Premier administrateur créé au démarrage quand la base n'a aucun compte */
  bootstrapAdmin: {
    email: string | undefined;
    password: string | undefined;
    name: string | undefined;
  };
  trustProxy: boolean;
  /** Cookie de session marqué Secure : derrière Caddy (HTTPS) ou en production */
  secureCookies: boolean;
  /** Expéditeur affiché dans l'aperçu des e-mails */
  senderName: string | undefined;
  /** Valeur initiale du budget Claude du mois, en dollars */
  monthlyBudgetUsd: number;
  usdToEur: number;
  dataDir: string;
  port: number;
  host: string;
  /** Valeurs acceptées pour l'en-tête Host (protection contre le DNS rebinding) */
  allowedHosts: string[];
  extractionModel: string;
  writingModel: string;
  /** Recherche de prospects : planification et découverte avec la recherche web */
  discoveryModel: string;
  /** Vérification des critères et enrichissement de chaque candidat */
  discoveryVerifyModel: string;
  /** Plafond par défaut des dépenses d'une recherche (jetons et recherches web), en dollars */
  discoveryMaxUsdPerSearch: number;
  production: boolean;
  /** Exécutable Chromium imposé */
  chromiumPath: string | undefined;
  /** Clé de chiffrement des secrets gardés dans la base ; sans variable, celle créée à côté de la base */
  mailboxEncryptionKey: string | undefined;
  /** Le S3 des fichiers déposés ; undefined : ils sont dans `dataDir` */
  filesS3: S3Config | undefined;
}
export interface S3Config {
  /** Vide : AWS */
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
  // Lue seulement quand on en a besoin : importer ce fichier n'écrit rien sur le disque
  get mailboxEncryptionKey() {
    return loaded.mailboxEncryptionKey ?? storedEncryptionKey(loaded.dataDir);
  },
};

/** Outil joignable d'ailleurs que de cette machine (production, ou serveur hors de 127.0.0.1) : comptes obligatoires */
export function isExposed(appConfig: Pick<AppConfig, 'production' | 'host'>): boolean {
  return appConfig.production || !['127.0.0.1', 'localhost', '::1'].includes(appConfig.host);
}

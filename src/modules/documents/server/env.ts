/** Variables d'environnement du module. Hors production, sans rien régler : le MinIO de docker-compose.yml. */
const local = process.env.NODE_ENV !== 'production' && !process.env.DOCUMENTS_S3_BUCKET;
const read = (name: string, minio?: string): string | undefined =>
  process.env[`DOCUMENTS_S3_${name}`]?.trim() || (local ? minio : undefined);

export const env = {
  /** Vide : AWS */
  endpoint: read('ENDPOINT', 'http://127.0.0.1:9034'),
  region: read('REGION') ?? 'auto',
  bucket: read('BUCKET', 'decroche-documents'),
  accessKeyId: read('ACCESS_KEY_ID', 'decroche-dev'),
  secretAccessKey: read('SECRET_ACCESS_KEY', 'decroche-dev-secret'),
  forcePathStyle: read('FORCE_PATH_STYLE', 'true') === 'true',
};

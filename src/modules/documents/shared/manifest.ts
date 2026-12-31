import type { ModuleManifest } from '../../../sdk/shared.js';

export const manifest: ModuleManifest = {
  id: 'documents',
  name: 'Documents',
  description:
    'Tes flyers, propositions et tableaux au même endroit, et ceux de chaque client sur sa page.',
  version: '1.1.0',
  author: 'Décroche',
  category: 'sell',
  enabledByDefault: true,
  env: [
    {
      name: 'DOCUMENTS_S3_BUCKET',
      description: 'Bucket privé où vont les documents.',
      required: true,
    },
    {
      name: 'DOCUMENTS_S3_ACCESS_KEY_ID',
      description: 'Identifiant de la clé du stockage S3.',
      required: true,
    },
    {
      name: 'DOCUMENTS_S3_SECRET_ACCESS_KEY',
      description: 'Clé secrète du stockage S3.',
      required: true,
    },
    {
      name: 'DOCUMENTS_S3_ENDPOINT',
      description: 'Adresse du stockage S3 ; vide pour AWS.',
      required: false,
    },
    {
      name: 'DOCUMENTS_S3_REGION',
      description: 'Région du stockage S3, « auto » sinon.',
      required: false,
    },
    {
      name: 'DOCUMENTS_S3_FORCE_PATH_STYLE',
      description: '« true » pour MinIO : le bucket est dans l’adresse.',
      required: false,
    },
  ],
};

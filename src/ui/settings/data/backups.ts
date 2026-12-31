/** Sauvegardes : leur nom de fichier dit d'où elles viennent, on le dit avec des mots */
import { tr } from '../../../shared/i18n';
import type { BackupFile } from '../../../shared/types';

export function originOf({ name }: BackupFile): string {
  if (name.endsWith('-manuelle.sqlite')) return tr('Faite à la main');
  if (name.endsWith('-avant-restauration.sqlite')) return tr('Juste avant une restauration');
  return tr('Automatique');
}

export const downloadUrl = ({ name }: BackupFile): string =>
  `/api/data/backups/${encodeURIComponent(name)}`;

/** Backups: their file name says where they come from, we say it in words */
import { tr } from '../../../shared/i18n';
import type { BackupFile } from '../../../shared/types';

export function originOf({ name }: BackupFile): string {
  if (name.endsWith('-manual.sqlite')) return tr('Made by hand');
  if (name.endsWith('-before-restore.sqlite')) return tr('Just before a restore');
  return tr('Automatic');
}

export const downloadUrl = ({ name }: BackupFile): string =>
  `/api/data/backups/${encodeURIComponent(name)}`;

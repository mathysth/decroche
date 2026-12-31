/** Sauvegardes gardées de chaque sorte (automatique, manuelle, avant une restauration) */
export const KEEP_BACKUPS = 14;
export const BACKUP_PREFIX = 'decroche-';
export const AUTO_LABEL = 'auto';

const isBackup = (name: string) => name.startsWith(BACKUP_PREFIX) && name.endsWith('.sqlite');

/** Sorte d'une sauvegarde, écrite après l'heure : « decroche-2026-12-28T10-00-00-000Z-auto.sqlite » */
const labelOf = (name: string) => /Z-([\w-]+)\.sqlite$/.exec(name)?.[1] ?? '';

/**
 * Fichiers à supprimer pour garder les `keep` plus récents de chaque sorte (noms horodatés, triables) ; pur. Comptées
 * ensemble, des sauvegardes manuelles répétées effaceraient l'historique automatique.
 */
export function backupsToPrune(names: readonly string[], keep = KEEP_BACKUPS): string[] {
  const byLabel = new Map<string, string[]>();
  for (const name of names.filter(isBackup).sort()) {
    const label = labelOf(name);
    byLabel.set(label, [...(byLabel.get(label) ?? []), name]);
  }
  return [...byLabel.values()].flatMap((group) => group.slice(0, Math.max(0, group.length - keep)));
}

/** La sauvegarde automatique de ce jour (UTC, comme les noms) existe-t-elle déjà ? */
export function hasAutomaticBackup(names: readonly string[], now: Date): boolean {
  const day = `${BACKUP_PREFIX}${now.toISOString().slice(0, 10)}`;
  return names.some(
    (name) => name.startsWith(day) && isBackup(name) && labelOf(name) === AUTO_LABEL,
  );
}

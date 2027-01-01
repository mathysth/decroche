/** Backups kept of each kind (automatic, manual, before a restore) */
export const KEEP_BACKUPS = 14;
export const BACKUP_PREFIX = 'decroche-';
export const AUTO_LABEL = 'auto';

const isBackup = (name: string) => name.startsWith(BACKUP_PREFIX) && name.endsWith('.sqlite');

/** Kind of a backup, written after the time: “decroche-2026-12-28T10-00-00-000Z-auto.sqlite” */
const labelOf = (name: string) => /Z-([\w-]+)\.sqlite$/.exec(name)?.[1] ?? '';

/**
 * Files to delete to keep the `keep` most recent of each kind (timestamped, sortable names); pure. Counted together,
 * repeated manual backups would wipe out the automatic history.
 */
export function backupsToPrune(names: readonly string[], keep = KEEP_BACKUPS): string[] {
  const byLabel = new Map<string, string[]>();
  for (const name of names.filter(isBackup).sort()) {
    const label = labelOf(name);
    byLabel.set(label, [...(byLabel.get(label) ?? []), name]);
  }
  return [...byLabel.values()].flatMap((group) => group.slice(0, Math.max(0, group.length - keep)));
}

/** Does today's automatic backup (UTC, like the names) already exist? */
export function hasAutomaticBackup(names: readonly string[], now: Date): boolean {
  const day = `${BACKUP_PREFIX}${now.toISOString().slice(0, 10)}`;
  return names.some(
    (name) => name.startsWith(day) && isBackup(name) && labelOf(name) === AUTO_LABEL,
  );
}

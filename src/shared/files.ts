/** The files that modules keep (`core.files`) */
export interface ModuleFile {
  id: number;
  name: string;
  /** In bytes */
  size: number;
  /** Which client it is filed under; null: for the whole team */
  clientId: number | null;
  addedBy: { id: number; name: string } | null;
  addedAt: string;
}

/** `files` of module.json: what its author reserves, from a page. With nothing, everyone can do everything. */
export interface FileRules {
  /** Files not filed under any client: only an administrator adds, changes and deletes them */
  team?: 'admin';
  update?: 'admin' | 'author';
  remove?: 'admin' | 'author';
}

export const FILE_BYTES = 25 * 1024 * 1024;
export const FILES_PER_MODULE = 20_000;
export const FILE_NAME_MAX = 200;

/**
 * A Mac sends “é” as two characters: put back into one, so the name can be searched and compared. A name, never a path.
 */
export const fileName = (name: string): string =>
  name
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f/\\]+/g, ' ')
    .trim()
    .slice(0, FILE_NAME_MAX);

/** “Proposition.pdf” renamed to “Offre Royal” stays a PDF: without its extension, it would no longer open */
export function renamedFile(current: string, wanted: string): string {
  const extension = /\.[a-z0-9]{1,8}$/i.exec(current)?.[0] ?? '';
  const name = fileName(wanted);
  if (!name || !extension || name.toLowerCase().endsWith(extension.toLowerCase())) return name;
  return name.slice(0, FILE_NAME_MAX - extension.length) + extension;
}

/** Les fichiers que gardent les modules (`core.files`) */
export interface ModuleFile {
  id: number;
  name: string;
  /** En octets */
  size: number;
  /** Chez quel client il est rangé ; null : à toute l'équipe */
  clientId: number | null;
  addedBy: { id: number; name: string } | null;
  addedAt: string;
}

/** `files` de module.json : ce que son auteur réserve, depuis une page. Sans rien, tout le monde peut tout. */
export interface FileRules {
  /** Les fichiers rangés chez aucun client : seul un administrateur en ajoute, les change et les supprime */
  team?: 'admin';
  update?: 'admin' | 'author';
  remove?: 'admin' | 'author';
}

export const FILE_BYTES = 25 * 1024 * 1024;
export const FILES_PER_MODULE = 20_000;
export const FILE_NAME_MAX = 200;

/** Un Mac envoie « é » en deux signes : remis en un seul, le nom se cherche et se compare. Un nom, jamais un chemin. */
export const fileName = (name: string): string =>
  name
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f/\\]+/g, ' ')
    .trim()
    .slice(0, FILE_NAME_MAX);

/** « Proposition.pdf » renommé « Offre Royal » reste un PDF : sans son extension, il ne s'ouvrirait plus */
export function renamedFile(current: string, wanted: string): string {
  const extension = /\.[a-z0-9]{1,8}$/i.exec(current)?.[0] ?? '';
  const name = fileName(wanted);
  if (!name || !extension || name.toLowerCase().endsWith(extension.toLowerCase())) return name;
  return name.slice(0, FILE_NAME_MAX - extension.length) + extension;
}

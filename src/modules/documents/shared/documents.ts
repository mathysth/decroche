export interface StoredDocument {
  id: number;
  name: string;
  size: number;
  addedAt: string;
  /** Chez quel client il est rangé ; null : il est à toute l'équipe */
  client: { id: number; name: string } | null;
}

export const MAX_BYTES = 25 * 1024 * 1024;
export const NAME_MAX = 200;

/** « Proposition.pdf » renommé « Offre Royal » reste un PDF : sans son extension, il ne s'ouvrirait plus */
export function renamed(current: string, wanted: string): string {
  const extension = /\.[a-z0-9]{1,8}$/i.exec(current)?.[0] ?? '';
  const name = wanted.trim();
  if (!extension || name.toLowerCase().endsWith(extension.toLowerCase()))
    return name.slice(0, NAME_MAX);
  return name.slice(0, NAME_MAX - extension.length) + extension;
}

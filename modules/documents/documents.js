/** Dossiers et recherche. Un dossier est un client ; null : ce qui est à toute l'équipe. */

const simple = (text) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** Tous les mots cherchés, sans tenir compte des accents ni de l'ordre */
export function matcher(query) {
  const words = simple(query).split(/\s+/).filter(Boolean);
  return (text) => words.every((word) => simple(text).includes(word));
}

/** Les clients qui ont un fichier, par ordre alphabétique ; `names` : id → nom */
export function foldersOf(files, names) {
  const counts = new Map();
  for (const { clientId } of files)
    if (names.has(clientId)) counts.set(clientId, (counts.get(clientId) ?? 0) + 1);
  return [...counts]
    .map(([id, count]) => ({ id, name: names.get(id), count }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Partout à la fois ; `clients` : ceux que l'application trouve avec ces mots, même sans fichier */
export function search(query, { files, folders, names, clients }) {
  const matches = matcher(query);
  const found = new Set(clients.map(({ id }) => id));
  const filled = new Set(folders.map(({ id }) => id));
  return {
    files: files.filter(({ name, clientId }) => matches(`${name} ${names.get(clientId) ?? ''}`)),
    folders: [
      ...folders.filter(({ id, name }) => found.has(id) || matches(name)),
      ...clients
        .filter(({ id }) => !filled.has(id))
        .slice(0, 12)
        .map(({ id, name }) => ({ id, name, count: 0 })),
    ],
  };
}

export function iconOf(name) {
  if (/\.(?:png|jpe?g|gif|webp|avif)$/i.test(name)) return 'image';
  return /\.(?:xls[xm]?|csv|ods)$/i.test(name) ? 'table' : 'file';
}

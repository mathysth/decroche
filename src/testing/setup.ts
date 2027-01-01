/** Avant chaque fichier de test : un dossier de données jetable, jamais celui de ~/.decroche */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-test-'));

/** Node n'a pas de `localStorage` : les modules de l'interface le lisent dès leur chargement */
const kept = new Map<string, string>();
globalThis.localStorage ??= {
  get length() {
    return kept.size;
  },
  key: (index) => [...kept.keys()][index] ?? null,
  getItem: (key) => kept.get(key) ?? null,
  setItem: (key, value) => void kept.set(key, value),
  removeItem: (key) => void kept.delete(key),
  clear: () => kept.clear(),
};

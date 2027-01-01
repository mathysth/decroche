/** Before each test file: a throwaway data folder, never the ~/.decroche one */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-test-'));

/** Node has no `localStorage`: the interface modules read it as soon as they load */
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

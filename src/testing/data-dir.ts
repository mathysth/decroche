/** Avant chaque fichier de test : un dossier de données jetable, jamais celui de ~/.decroche */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-test-'));

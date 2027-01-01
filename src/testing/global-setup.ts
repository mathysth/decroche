/**
 * Once for all the tests: the empty database each test file starts from (setup.ts). As in the application, the modules
 * are loaded before it is opened: the generated migrations need their tables.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export default function prepare(): () => void {
  const folder = mkdtempSync(join(tmpdir(), 'decroche-template-'));
  execFileSync(process.execPath, ['--import', 'tsx', 'src/testing/template.ts'], {
    env: { ...process.env, DATA_DIR: folder },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  process.env.DECROCHE_TEMPLATE = join(folder, 'decroche.sqlite');
  return () => rmSync(folder, { recursive: true, force: true });
}

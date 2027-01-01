/**
 * New module ready to fill in: `pnpm module:new weather "Weather" "What the weather is like at your clients’."` It is off by
 * default: turn it on in Settings → Modules. Guide: docs/modules/.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [id, name, description] = process.argv.slice(2).filter((value) => value !== '--');
const stop = (message) => {
  console.error(message);
  process.exit(1);
};
if (!id || !name || !description)
  stop('Usage: pnpm module:new <id> "<Name>" "<What it brings, in one sentence>"');
if (!/^[a-z][a-z0-9-]{1,39}$/.test(id) || ['admin', 'enabled', 'core'].includes(id))
  stop(
    `“${id}”: lowercase letters, digits and hyphens, 2 to 40 characters, and not admin, enabled or core.`,
  );
if (/[\r\n]/.test(name + description))
  stop('The name and the description must each fit on one line.');

const folder = fileURLToPath(new URL(`../src/modules/${id}`, import.meta.url));
if (existsSync(folder)) stop(`src/modules/${id} already exists.`);

const text = (value) => `'${value.replace(/[\\']/g, '\\$&')}'`;
const key = (value) => (/^[A-Za-z_]\w*$/.test(value) ? value : text(value));
const files = {
  'shared/manifest.ts': `import type { ModuleManifest } from '../../../sdk/shared.js';

export const manifest: ModuleManifest = {
  id: ${text(id)},
  name: ${text(name)},
  description:${text(description).length > 83 ? '\n    ' : ' '}${text(description)},
  version: '0.1.0',
  // The menu space its pages go in: prospect, follow, sell or manage
  // category: 'prospect',
  // More fields in every client's record, without writing any interface:
  // recordFields: [{ key: 'seats', label: 'Seats', type: 'number', ask: 'Number of seats' }],
};
`,
  'server/index.ts': `import { defineServerModule, getLeadRow } from '../../../sdk/server.js';
import { manifest } from '../shared/manifest.js';

export default defineServerModule({
  manifest,
  lead: {
    // A block in every client's details, drawn by the application
    blocks: (leadId) => {
      const { city } = getLeadRow(leadId);
      return [
        {
          id: 'summary',
          title: manifest.name,
          items: [{ type: 'field', label: 'City', value: city ?? 'Unknown' }],
        },
      ];
    },
  },
});
`,
  'ui/index.ts': `import { defineUiModule } from '../../../sdk/ui';

/** Tabs, pages, columns, settings: see UiModule in src/ui/modules/types.ts */
export default defineUiModule({ id: ${text(id)} });
`,
  'ui/locales/fr.ts': `/** Texts of your screens, passed to tr(): { 'English text': 'French text' } */
export const fr: Record<string, string> = {};

/** Texts of the manifest and messages of the server */
export const frServer: Record<string, string> = {
${[...new Set([name, description])].map((value) => `  ${key(value)}: ${text(value)},`).join('\n')}
};
`,
};
for (const [path, content] of Object.entries(files)) {
  const file = join(folder, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}
console.log(`Module created in src/modules/${id}. Next:
  1. put the French in ui/locales/fr.ts;
  2. restart \`pnpm dev\`, then turn it on in Settings → Modules;
  3. check with \`pnpm typecheck\`.`);

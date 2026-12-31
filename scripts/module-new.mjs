/**
 * Nouveau module prêt à remplir : `pnpm module:new meteo "Météo" "Le temps qu’il fait chez tes clients."`
 * Il est éteint par défaut : on l'allume dans Réglages → Modules. Guide : docs/modules/.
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
  stop('Usage : pnpm module:new <identifiant> "<Nom>" "<Ce que ça apporte, en une phrase>"');
if (!/^[a-z][a-z0-9-]{1,39}$/.test(id) || ['admin', 'enabled', 'core'].includes(id))
  stop(
    `« ${id} » : minuscules, chiffres et tirets, 2 à 40 signes, et ni admin, ni enabled, ni core.`,
  );
if (/[\r\n]/.test(name + description)) stop('Le nom et la description tiennent sur une ligne.');

const folder = fileURLToPath(new URL(`../src/modules/${id}`, import.meta.url));
if (existsSync(folder)) stop(`src/modules/${id} existe déjà.`);

const text = (value) => `'${value.replace(/[\\']/g, '\\$&')}'`;
const key = (value) => (/^[A-Za-z_]\w*$/.test(value) ? value : text(value));
const files = {
  'shared/manifest.ts': `import type { ModuleManifest } from '../../../sdk/shared.js';

export const manifest: ModuleManifest = {
  id: ${text(id)},
  name: ${text(name)},
  description:${text(description).length > 83 ? '\n    ' : ' '}${text(description)},
  version: '0.1.0',
  // L'espace du menu où vont ses pages : prospect, follow, sell ou manage
  // category: 'prospect',
  // Des champs de plus dans la fiche de chaque client, sans écrire d'interface :
  // recordFields: [{ key: 'seats', label: 'Couverts', type: 'number', ask: 'Nombre de couverts' }],
};
`,
  'server/index.ts': `import { defineServerModule, getLeadRow } from '../../../sdk/server.js';
import { manifest } from '../shared/manifest.js';

export default defineServerModule({
  manifest,
  lead: {
    // Un bloc dans les infos de chaque client, dessiné par l'application
    blocks: (leadId) => {
      const { city } = getLeadRow(leadId);
      return [
        {
          id: 'summary',
          title: manifest.name,
          items: [{ type: 'field', label: 'Ville', value: city ?? 'Inconnue' }],
        },
      ];
    },
  },
});
`,
  'ui/index.ts': `import { defineUiModule } from '../../../sdk/ui';

/** Onglets, pages, colonnes, réglages : voir UiModule dans src/ui/modules/types.ts */
export default defineUiModule({ id: ${text(id)} });
`,
  'ui/locales/en.ts': `/** Textes de tes écrans, passés à tr() */
export const en: Record<string, string> = {};

/** Textes du manifeste et messages du serveur */
export const enServer: Record<string, string> = {
${[...new Set([name, description])].map((value) => `  ${key(value)}: ${text(value)},`).join('\n')}
};
`,
};
for (const [path, content] of Object.entries(files)) {
  const file = join(folder, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}
console.log(`Module créé dans src/modules/${id}. Ensuite :
  1. mets l’anglais dans ui/locales/en.ts ;
  2. relance \`pnpm dev\`, puis allume-le dans Réglages → Modules ;
  3. vérifie avec \`pnpm typecheck\`.`);

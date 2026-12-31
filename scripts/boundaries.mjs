/**
 * Frontières entre le noyau et les modules, vérifiées par `pnpm typecheck` :
 * - le noyau n'importe aucun module : il les découvre dans src/modules ;
 * - un module n'importe que ses fichiers, src/sdk, et les modules cités dans `requires` ;
 * - un module avec qui il parle (événement, service, emplacement) est cité dans `requires` ou `uses` ;
 * - serveur et interface ne se mélangent pas.
 * Les tests (`*.spec.ts`) peuvent aussi lire src/testing et les `*-fixture` du noyau.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, posix, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../src', import.meta.url));
const unix = (path) => path.split(sep).join(posix.sep);
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*)(['"])([^'"\n]+)\1/g;

const requires = new Map();
const uses = new Map();
for (const { name } of readdirSync(join(root, 'modules'), { withFileTypes: true }).filter((entry) =>
  entry.isDirectory(),
)) {
  const manifest = join(root, 'modules', name, 'shared/manifest.ts');
  const card = existsSync(manifest) ? (await import(pathToFileURL(manifest).href)).manifest : {};
  requires.set(name, card.requires ?? []);
  uses.set(name, card.uses ?? []);
}

/** « modules/places/ui/index.ts » → { area: 'module', id: 'places', side: 'ui' } */
function place(path) {
  const parts = path.split('/');
  return parts[0] === 'modules'
    ? { area: 'module', id: parts[1], side: parts[2] }
    : { area: parts[0], side: parts[0] };
}

function problem(file, target) {
  const from = place(file);
  const spec = /\.spec\.ts$/.test(file);
  if (!target.startsWith('.')) return null;
  const path = unix(relative(root, join(root, dirname(file), target)));
  const to = place(path);
  // Le contrat est décrit une seule fois dans src/sdk, qui a le droit de tout lire dans le noyau
  if (to.area === 'testing')
    return spec || from.area === 'testing' ? null : 'src/testing ne sert qu’aux tests';
  if (from.area === 'testing') return null;
  if (from.area !== 'module')
    return to.area === 'module'
      ? 'le noyau ne connaît aucun module : ajoute un point d’entrée dans modules/types.ts'
      : from.side === 'server' && to.side === 'ui'
        ? 'le serveur ne lit pas l’interface'
        : from.side === 'ui' && to.side === 'server'
          ? 'l’interface ne lit pas le serveur'
          : from.side === 'shared' && to.side !== 'shared'
            ? 'src/shared ne lit que src/shared'
            : null;

  if (to.area === 'module') {
    if (to.id !== from.id && !requires.get(from.id)?.includes(to.id))
      return `ajoute « ${to.id} » à requires dans son manifeste, ou passe-toi de ce module`;
    return to.side === from.side || to.side === 'shared'
      ? null
      : `${from.side}/ ne lit pas ${to.side}/ : mets ce qui est commun dans shared/`;
  }
  if (to.area !== 'sdk')
    return spec && /-fixture(\.js)?$/.test(path)
      ? null
      : 'un module passe par src/sdk : ajoute-y ce qui manque';
  const door = path.replace(/^sdk\/|\.(js|ts)$/g, '');
  const doors = { server: ['server', 'shared'], ui: ['ui', 'components', 'shared'] };
  return (doors[from.side] ?? ['shared']).includes(door)
    ? null
    : `sdk/${door} n’est pas fait pour ${from.side}/`;
}

/** 'find.accepted', isModuleOn('find') */
const NAMED = /'([a-z][a-z0-9-]*)\.[a-z][a-z0-9_]*'|\bisModule(?:On|Active)\('([a-z0-9-]+)'\)/g;
/** Ce qu'un module décrit dans son dossier shared/ et qui porte son nom : 'find.accepted' */
const links = new Set(
  [...requires.keys()].flatMap((id) => {
    const folder = join(root, 'modules', id, 'shared');
    if (!existsSync(folder)) return [];
    return readdirSync(folder, { recursive: true })
      .map(String)
      .filter((file) => file.endsWith('.ts'))
      .flatMap((file) =>
        [...readFileSync(join(folder, file), 'utf8').matchAll(NAMED)]
          .filter(([, link]) => link === id)
          .map(([literal]) => literal),
      );
  }),
);

/** Autres modules nommés dans ce fichier */
function silentLinks(file, text) {
  const { area, id } = place(file);
  if (area !== 'module' || /\.spec\.ts$/.test(file)) return [];
  const named = new Set(
    [...text.matchAll(NAMED)]
      .filter(([literal, link]) => !link || links.has(literal))
      .map(([, link, on]) => link ?? on),
  );
  return [...named]
    .filter((other) => other !== id && requires.has(other))
    .filter((other) => ![...requires.get(id), ...uses.get(id)].includes(other))
    .map((other) => `src/${file}\n  parle à « ${other} » : ajoute-le à uses dans son manifeste`);
}

const problems = readdirSync(root, { recursive: true })
  .map(unix)
  .filter((file) => /\.(ts|vue)$/.test(file))
  .flatMap((file) => {
    const text = readFileSync(join(root, file), 'utf8');
    return [
      ...[...text.matchAll(IMPORT)].flatMap(([, , target]) => {
        const reason = problem(file, target);
        return reason ? [`src/${file}\n  importe ${target} : ${reason}`] : [];
      }),
      ...silentLinks(file, text),
    ];
  });

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`Frontières respectées, ${requires.size} modules.`);

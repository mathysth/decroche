/**
 * Boundaries between the core and the modules, checked by `pnpm typecheck`:
 * - the core imports no module: it discovers them in src/modules;
 * - a module imports only its own files, src/sdk, and the modules listed in `requires`;
 * - a module it talks to (event, service, slot) is listed in `requires` or `uses`;
 * - server and UI do not mix. Tests (`*.spec.ts`) may also read src/testing and the core's `*-fixture` files.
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

/** “modules/places/ui/index.ts” → { area: 'module', id: 'places', side: 'ui' } */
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
  // The contract is described only once, in src/sdk, which is allowed to read everything in the core
  if (to.area === 'testing')
    return spec || from.area === 'testing' ? null : 'src/testing is only for tests';
  if (from.area === 'testing') return null;
  if (from.area !== 'module')
    return to.area === 'module'
      ? 'the core knows no module: add an entry point in modules/types.ts'
      : from.side === 'server' && to.side === 'ui'
        ? 'the server does not read the interface'
        : from.side === 'ui' && to.side === 'server'
          ? 'the interface does not read the server'
          : from.side === 'shared' && to.side !== 'shared'
            ? 'src/shared only reads src/shared'
            : null;

  if (to.area === 'module') {
    if (to.id !== from.id && !requires.get(from.id)?.includes(to.id))
      return `add “${to.id}” to requires in its manifest, or do without this module`;
    return to.side === from.side || to.side === 'shared'
      ? null
      : `${from.side}/ doesn’t read ${to.side}/: put what they share in shared/`;
  }
  if (to.area !== 'sdk')
    return spec && /-fixture(\.js)?$/.test(path)
      ? null
      : 'a module goes through src/sdk: add what is missing there';
  const door = path.replace(/^sdk\/|\.(js|ts)$/g, '');
  const doors = { server: ['server', 'database', 'shared'], ui: ['ui', 'components', 'shared'] };
  return (doors[from.side] ?? ['shared']).includes(door)
    ? null
    : `sdk/${door} is not meant for ${from.side}/`;
}

/** 'find.accepted', isModuleOn('find') */
const NAMED = /'([a-z][a-z0-9-]*)\.[a-z][a-z0-9_]*'|\bisModule(?:On|Active)\('([a-z0-9-]+)'\)/g;
/** What a module describes in its shared/ folder that carries its name: 'find.accepted' */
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

/** Other modules named in this file */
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
    .map((other) => `src/${file}\n  talks to “${other}”: add it to uses in its manifest`);
}

const problems = readdirSync(root, { recursive: true })
  .map(unix)
  .filter((file) => /\.(ts|vue)$/.test(file))
  .flatMap((file) => {
    const text = readFileSync(join(root, file), 'utf8');
    return [
      ...[...text.matchAll(IMPORT)].flatMap(([, , target]) => {
        const reason = problem(file, target);
        return reason ? [`src/${file}\n  imports ${target}: ${reason}`] : [];
      }),
      ...silentLinks(file, text),
    ];
  });

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`Boundaries respected, ${requires.size} modules.`);

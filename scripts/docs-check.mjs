/**
 * La documentation des modules dit vrai :
 * - chaque bloc de code qui porte un nom de fichier (`title="src/modules/…"`) se compile avec le vrai SDK ;
 * - chaque point d'entrée des types y est cité.
 */
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
const docs = join(root, 'docs/modules');
const pages = readdirSync(docs, { recursive: true })
  .map(String)
  .filter((file) => file.endsWith('.md'))
  .map((file) => ({ file, text: readFileSync(join(docs, file), 'utf8') }));
const problems = [];

/* ---- Les points d'entrée ---------------------------------------------------------------------------------------------- */

const everything = pages.map(({ text }) => text).join('\n');
const cited = (name) =>
  new RegExp(`(?<![\\w-])${name.replaceAll('.', '\\.')}(?![\\w-])`).test(everything);

/** Noms d'une interface ; un groupe (`lead`, `ai`…) donne « lead.blocks » */
function entries(file, name) {
  const source = ts.createSourceFile(file, readFileSync(join(root, file), 'utf8'), 99, true);
  const found = source.statements.find(
    (node) => ts.isInterfaceDeclaration(node) && node.name.text === name,
  );
  return found.members.flatMap((member) =>
    member.type && ts.isTypeLiteralNode(member.type)
      ? member.type.members.map((inner) => `${member.name.text}.${inner.name.text}`)
      : [member.name.text],
  );
}
/** `thread.say` est décrit avec `thread` ; `lead.blocks` doit l'être en entier */
const WHOLE = new Set(['thread', 'defaults', 'id']);
for (const [file, name] of [
  ['src/server/modules/types.ts', 'ServerModule'],
  ['src/ui/modules/types.ts', 'UiModule'],
])
  for (const entry of entries(file, name)) {
    const group = entry.split('.')[0];
    const wanted = WHOLE.has(group) ? group : entry;
    if (!cited(wanted)) problems.push(`${name}.${entry} (${file}) n’est cité dans aucune page`);
  }
const { CORE_EVENTS } = await import('../src/shared/module-links.ts');
for (const event of CORE_EVENTS) if (!cited(event)) problems.push(`Événement ${event} non cité`);

/* ---- Les exemples ------------------------------------------------------------------------------------------------------- */

const FILE = /^```\w+ title="(src\/modules\/[^"]+)"\n([\s\S]*?)^```$/gm;
const examples = pages.flatMap(({ file, text }) =>
  [...text.matchAll(FILE)].map(([, path, code]) => ({ page: file, path, code })),
);
const work = mkdtempSync(join(root, 'node_modules/.docs-check-'));
try {
  for (const folder of ['sdk', 'server', 'shared', 'ui']) {
    mkdirSync(join(work, 'src'), { recursive: true });
    symlinkSync(join(root, 'src', folder), join(work, 'src', folder), 'dir');
  }
  for (const { page, path, code } of examples) {
    const target = join(work, path);
    if (existsSync(target)) problems.push(`${path} est écrit deux fois (${page})`);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, code);
  }
  writeFileSync(
    join(work, 'tsconfig.json'),
    JSON.stringify({
      extends: '../../tsconfig.server.json',
      compilerOptions: { noEmit: true, rootDir: '/' },
      include: ['src/modules/**/*.ts'],
      exclude: [],
    }),
  );
  const tsc = spawnSync(process.execPath, [
    join(dirname(fileURLToPath(import.meta.resolve('typescript'))), 'tsc.js'),
    '-p',
    work,
    '--pretty',
    'false',
  ]);
  if (tsc.status !== 0)
    problems.push(String(tsc.stdout).replaceAll(/[^\n(]*(?=src\/modules\/)/g, ''));
} finally {
  rmSync(work, { recursive: true, force: true });
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`Documentation à jour, ${examples.length} fichiers d’exemple compilés.`);

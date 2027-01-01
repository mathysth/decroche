/**
 * The module docs tell the truth:
 * - every code block with a file name (`title="src/modules/…"`) compiles against the real SDK;
 * - every module written out in full (`title="modules/…"`) is prepared as in the application, translations included;
 * - every type entry point is mentioned there.
 */
import { spawnSync } from 'node:child_process';
import {
  cpSync,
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

/* ---- The entry points ------------------------------------------------------------------------------------------------- */

const everything = pages.map(({ text }) => text).join('\n');
const cited = (name) =>
  new RegExp(`(?<![\\w-])${name.replaceAll('.', '\\.')}(?![\\w-])`).test(everything);

/** Names of an interface; a group (`lead`, `ai`…) gives “lead.blocks” */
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
/** `thread.say` is described with `thread`; `lead.blocks` must be described in full */
const WHOLE = new Set(['thread', 'defaults', 'id']);
for (const [file, name] of [
  ['src/server/modules/types.ts', 'ServerModule'],
  ['src/ui/modules/types.ts', 'UiModule'],
])
  for (const entry of entries(file, name)) {
    const group = entry.split('.')[0];
    const wanted = WHOLE.has(group) ? group : entry;
    if (!cited(wanted)) problems.push(`${name}.${entry} (${file}) is not mentioned on any page`);
  }
const { CORE_EVENTS } = await import('../src/shared/module-links.ts');
for (const event of CORE_EVENTS)
  if (!cited(event)) problems.push(`Event ${event} is not mentioned`);

const { KIT_NAMES, SERVER_NAMES } = await import('../src/shared/kit.ts');
for (const name of [...KIT_NAMES, ...SERVER_NAMES])
  if (!cited(`\`${name}\``))
    problems.push(`“${name}” from “decroche” is not mentioned on any page`);
const { UI_METHODS } = await import('../src/shared/module-frame.ts');
const methods = [
  'src/server/core/methods.ts',
  'src/server/core/files.ts',
  'src/server/core/mail.ts',
  'src/server/core/sales.ts',
  'src/modules/builder/server/methods.ts',
].flatMap((file) =>
  [...readFileSync(join(root, file), 'utf8').matchAll(/^ {4}name: '([a-z]+\.\w+)'/gm)].map(
    ([, name]) => name,
  ),
);
for (const name of [...methods, ...UI_METHODS.map((method) => method.name)])
  if (!cited(name)) problems.push(`core.${name} is not mentioned on any page`);

/* ---- The examples ------------------------------------------------------------------------------------------------------- */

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
  // A file added to a module that exists is compiled among its own
  for (const id of new Set(examples.map(({ path }) => path.split('/')[2])))
    for (const side of ['server', 'shared']) {
      const folder = join('src/modules', id, side);
      if (existsSync(join(root, folder)))
        cpSync(join(root, folder), join(work, folder), {
          recursive: true,
          filter: (source) => !source.endsWith('.spec.ts'),
        });
    }
  for (const { page, path, code } of examples) {
    const target = join(work, path);
    if (existsSync(target)) problems.push(`${path} is written twice (${page})`);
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

const { compile } = await import('../src/modules/builder/server/compile.ts');
const { readManifest } = await import('../src/modules/builder/server/manifest-schema.ts');
// module.json files shown on their own are valid too, apart from their files
for (const { file, text } of pages)
  for (const [, card] of text.matchAll(/^```json\n(\{\n {2}"name"[\s\S]*?)^```$/gm)) {
    const { pages: shown = [], client, found, sale } = JSON.parse(card);
    const views = [...shown, client, found, sale].flatMap((view) => view?.file ?? []);
    const { errors } = readManifest({
      'module.json': card,
      ...Object.fromEntries(views.map((view) => [view, ''])),
    });
    for (const { message } of errors) problems.push(`${file}, module.json: ${message}`);
  }
const whole = new Map();
for (const { text } of pages)
  for (const [, id, path, code] of text.matchAll(
    /^```\w+ title="modules\/([\w-]+)\/([^"]+)"\n([\s\S]*?)^```$/gm,
  ))
    whole.set(id, { ...whole.get(id), [path]: code });
for (const [id, files] of whole) {
  const { errors } = await compile(files);
  for (const { file, line, message } of errors)
    problems.push(`modules/${id}/${file}, line ${line}: ${message}`);
  const { events = [] } = JSON.parse(files['module.json']);
  for (const [, name] of (files['server.js'] ?? '').matchAll(/events\.emit\(\{ name: '(\w+)'/g))
    if (!events.some((event) => event.name === name))
      problems.push(`modules/${id}/module.json: the event “${name}” is not declared`);
  const french = JSON.parse(files['locales/fr.json'] ?? '{}');
  for (const [path, code] of Object.entries(files))
    for (const [, said] of code.matchAll(/(?:(?<![\w.$])t|new Error)\('([^']+)'/g))
      if (french[said] === undefined)
        problems.push(`modules/${id}/${path}: “${said}” has no French translation`);
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(
  `Documentation up to date, ${examples.length} example files and ${whole.size} whole module compiled.`,
);

/**
 * Traductions de l'interface : chaque texte passé à tr() ou plural() doit exister en anglais, avec les
 * mêmes repères et les mêmes espaces au bord. Le noyau a son dictionnaire (ui/locales/en.ts), chaque module le sien
 * (modules/<id>/ui/locales/en.ts), où vont aussi les textes de son manifeste. Échoue s'il en manque ou s'il y en a trop ;
 * `--list` affiche les textes manquants en JSON.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../src', import.meta.url));
const STRING = `'(?:[^'\\\\]|\\\\.)*'|"(?:[^"\\\\]|\\\\.)*"`;
const unquote = (raw) =>
  raw
    .slice(1, -1)
    .replace(/&quot;/g, '"')
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, code) => String.fromCharCode(parseInt(code, 16)))
    .replace(/\\n/g, '\n')
    .replace(/\\(.)/g, '$1');

/** Texte → premier fichier où il sert */
function usedIn(folders) {
  const used = new Map();
  const files = folders
    .filter((folder) => existsSync(join(root, folder)))
    .flatMap((folder) =>
      readdirSync(join(root, folder), { recursive: true })
        .filter((name) => /\.(ts|vue)$/.test(name) && !/\.spec\.ts$|^locales/.test(name))
        .map((name) => join(root, folder, name)),
    );
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    const add = (key) => used.set(key, file.slice(root.length + 1));
    for (const match of source.matchAll(new RegExp(`\\btr\\(\\s*(${STRING})`, 'g')))
      add(unquote(match[1]));
    // plural(count, 'écart') : le singulier et le pluriel (« s » par défaut)
    for (const match of source.matchAll(
      new RegExp(`\\bplural\\(\\s*[^'"]*?,\\s*(${STRING})(?:\\s*,\\s*(${STRING}))?`, 'g'),
    )) {
      add(unquote(match[1]));
      add(match[2] ? unquote(match[2]) : `${unquote(match[1])}s`);
    }
  }
  return used;
}

const load = (path) => import(pathToFileURL(join(root, path)).href);

/** Textes d'un manifeste montrés à l'écran, traduits par trServer */
function manifestTexts({
  name,
  description,
  leadKinds = [],
  recordFields = [],
  settings = [],
  search,
}) {
  const { label, description: about, short, no, unclear, check, outOfScope } = search?.fit ?? {};
  return [
    name,
    description,
    ...leadKinds.flatMap((kind) => [kind.label, kind.plural, kind.sized, kind.opening]),
    ...recordFields.flatMap((field) => [field.label, field.unit, ...(field.choices ?? [])]),
    ...settings.flatMap((field) => [
      field.label,
      field.help,
      field.placeholder,
      field.unit,
      ...(field.choices ?? []).map((choice) => choice.label),
    ]),
    ...[label, about, short, no, unclear, check, outOfScope],
    ...(search?.examples ?? []),
    ...(search?.columns ?? []).flatMap((column) => [column.label, column.description]),
  ].filter(Boolean);
}

/** Étapes de l'IA déclarées par un module (`ai.steps`) : comment la page « Instructions » les dit */
function stepTexts(path) {
  if (!existsSync(join(root, path))) return [];
  const [, steps = ''] =
    /^ *steps: \[\n([\s\S]*?)^ {4}\],/m.exec(readFileSync(join(root, path), 'utf8')) ?? [];
  return [...steps.matchAll(new RegExp(`\\b(?:label|text|example):\\s*(${STRING})`, 'g'))].map(
    (match) => unquote(match[1]),
  );
}

const problems = [];
const missing = [];

const core = {
  used: usedIn(['ui', 'shared']),
  en: (await load('ui/locales/en.ts')).en,
  enServer: (await load('ui/locales/en-server.ts')).enServer,
};
// tr(verb) dans next-action.ts
for (const key of ['Appeler', 'Rappeler']) core.used.set(key, 'ui/next-action.ts');

const modules = [];
for (const id of readdirSync(join(root, 'modules'))) {
  const folder = `modules/${id}`;
  const dictionary = `${folder}/ui/locales/en.ts`;
  const manifest = [`${folder}/shared/manifest.ts`].find((path) => existsSync(join(root, path)));
  const { en = {}, enServer = {} } = existsSync(join(root, dictionary))
    ? await load(dictionary)
    : {};
  modules.push({
    id,
    used: usedIn([`${folder}/ui`, `${folder}/shared`]),
    en,
    enServer,
    steps: stepTexts(`${folder}/server/index.ts`),
    manifest: manifest ? (await load(manifest)).manifest : null,
  });
}

/** Ceux de `modules/`, dans le format de tout le monde : t() et locales/en.json */
const packed = readdirSync(join(root, '../modules')).map((id) => {
  const folder = join(root, '../modules', id);
  const used = new Map();
  for (const name of readdirSync(folder, { recursive: true }).map(String)) {
    if (!/\.(vue|js|ts)$/.test(name) || /\.spec\./.test(name)) continue;
    const source = readFileSync(join(folder, name), 'utf8');
    // Les refus de server.js se lisent à l'écran aussi
    const said = name === 'server.js' ? '(?<![\\w.$])t\\(|new Error\\(' : '(?<![\\w.$])t\\(';
    for (const match of source.matchAll(new RegExp(`(?:${said})\\s*(${STRING})`, 'g')))
      used.set(unquote(match[1]), `../modules/${id}/${name}`);
  }
  const read = (file) => JSON.parse(readFileSync(join(folder, file), 'utf8'));
  const card = read('module.json');
  const shown = [
    ...manifestTexts({
      ...card,
      leadKinds: card.trade?.kinds,
      recordFields: card.trade?.fields,
      search: card.trade,
    }),
    ...(card.trade?.targets ?? []).flatMap(({ label, hint }) => [label, hint]),
    ...(card.trade?.exclude ?? []).map(({ reason }) => reason),
    card.client?.label,
    card.found?.label,
    card.sale?.label,
    card.sale?.menu?.label,
    card.sale?.menu?.empty,
    card.sale?.journal?.note,
    ...Object.values(card.sale?.journal?.actions ?? {}),
    ...Object.values(card.sale?.journal?.fields ?? {}).map(({ label }) => label),
    ...(card.clientFields ?? []).flatMap(({ label, say }) => [label, say]),
    ...(card.assistant ?? []).flatMap(({ label, input }) => [
      label,
      ...Object.values(input).flatMap((field) => [
        field.label,
        ...Object.values(field.choices ?? {}),
      ]),
    ]),
    ...(card.pages ?? []).flatMap(({ label, words }) => [label, words]),
  ].filter(Boolean);
  return { id, used, shown, en: read('locales/en.json'), enServer: {} };
});

const need = (used, ...dictionaries) => {
  for (const [key, file] of used)
    if (!dictionaries.some((dictionary) => dictionary[key] !== undefined))
      missing.push([key, file]);
};
const noExtra = (used, dictionary, where) => {
  for (const key of Object.keys(dictionary))
    if (!used.has(key)) problems.push(`Inutilisé (${where}) : ${JSON.stringify(key)}`);
};

need(core.used, core.en);
noExtra(core.used, core.en, 'noyau');
for (const { id, used, en, enServer, manifest, steps } of modules) {
  for (const key of steps)
    if (enServer[key] === undefined) missing.push([key, `modules/${id}, étapes de l'IA`]);
  need(used, en, core.en);
  noExtra(used, en, id);
  for (const key of Object.keys(en))
    if (core.en[key] !== undefined)
      problems.push(`Déjà traduit par le noyau (${id}) : ${JSON.stringify(key)}`);
  if (manifest)
    for (const key of manifestTexts(manifest))
      if (enServer[key] === undefined) missing.push([key, `modules/${id}, manifeste`]);
}

for (const { id, used, shown, en } of packed) {
  need(used, en, core.en);
  for (const key of shown)
    if (en[key] === undefined) missing.push([key, `../modules/${id}/module.json`]);
  noExtra(new Map([...used, ...shown.map((key) => [key, id])]), en, `../modules/${id}`);
}

if (process.argv.includes('--list')) {
  console.log(JSON.stringify(missing.map(([key]) => key)));
  process.exit(0);
}
problems.unshift(...missing.map(([key, file]) => `Manquant (${file}) : ${JSON.stringify(key)}`));

const names = (text) => new Set([...text.matchAll(/\{(\w+)/g)].map((match) => match[1]));
for (const [key, text] of [core, ...modules, ...packed].flatMap(({ en, enServer }) => [
  ...Object.entries(en),
  ...Object.entries(enServer),
])) {
  const known = names(key);
  for (const name of names(text))
    if (!known.has(name)) problems.push(`Repère inconnu {${name}} : ${JSON.stringify(key)}`);
  // Un repère oublié perd une valeur ; seuls les accords (« s », « part »…) peuvent disparaître
  for (const name of known)
    if (!names(text).has(name) && !/^(s|e|es|x|ent|a|ont|sont|nt|part)\d*$/.test(name))
      problems.push(`Repère oublié {${name}} : ${JSON.stringify(key)}`);
  if (/^\s/.test(key) !== /^\s/.test(text) || /\s$/.test(key) !== /\s$/.test(text))
    problems.push(`Espaces au bord : ${JSON.stringify(key)}`);
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
const count = [core, ...modules, ...packed].reduce((total, { used }) => total + used.size, 0);
console.log(`${count} textes traduits, ${modules.length + packed.length} modules compris.`);

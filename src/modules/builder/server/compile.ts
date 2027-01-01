/**
 * Des fichiers au code exécuté. Vue et esbuild ne voient que les fichiers du module : aucun import n'atteint le disque ni le
 * réseau. Deux sorties : l'interface, pour la page isolée, et `server.js` (ou `server.ts`), pour le bac à sable du serveur.
 */
import { createHash } from 'node:crypto';

import { compileScript, compileStyle, compileTemplate, parse } from '@vue/compiler-sfc';
import { build, type Loader, type Message, type OnLoadResult, type Plugin } from 'esbuild';

import {
  eventPermission,
  KIT_NAMES,
  SERVER_NAMES,
  type AppCode,
  type LocaleTexts,
} from '../../../sdk/server.js';

import { LIMITS, type AppFiles, type AppManifest, type CodeError } from '../shared/app.js';
import { backFromFrench, inFrench } from '../shared/french.js';
import { readManifest } from './manifest-schema.js';
import { PAGE_SECRET } from './methods.js';

export interface Compiled {
  manifest: AppManifest | null;
  code: AppCode | null;
  server: string | null;
  errors: CodeError[];
}

const ENTRY = 'decroche:entry';
const SERVER_FILES = ['server.ts', 'server.js'];
const EXTENSIONS = ['', '.ts', '.js', '.vue', '.json', '/index.ts', '/index.js'];
/** Balises du kit écrites dans un modèle sans être importées : elles existent partout */
const KNOWN = new Set<string>(KIT_NAMES);

/** « ../lib/a » vu de « pages/Main.vue » → « lib/a » ; null au-dessus du module */
function joined(from: string, target: string): string | null {
  const parts = target.startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const part of target.split('/')) {
    if (!part || part === '.') continue;
    if (part !== '..') parts.push(part);
    else if (!parts.length) return null;
    else parts.pop();
  }
  return parts.join('/');
}

class SourceError extends Error {
  constructor(
    message: string,
    readonly line: number | null,
  ) {
    super(message);
  }
}
const lineOf = (error: unknown): number | null =>
  (error as { loc?: { start?: { line?: number }; line?: number } })?.loc?.start?.line ??
  (error as { loc?: { line?: number } })?.loc?.line ??
  null;
const firstLine = (error: unknown): string =>
  (error instanceof Error ? error.message : String(error))
    .replace(/^\[(?:@?vue\/compiler-sfc|vue\/.*?)\]\s*/, '')
    .split('\n')[0]!;

/** Un fichier .vue → un module JavaScript, et ses styles à part */
function compileVue(path: string, source: string): { js: string; css: string } {
  const { descriptor, errors } = parse(source, { filename: path, sourceMap: false });
  if (errors.length) throw new SourceError(firstLine(errors[0]), lineOf(errors[0]));
  const id = `m${createHash('sha256').update(path).digest('hex').slice(0, 8)}`;
  const scoped = descriptor.styles.some((style) => style.scoped);
  const scope = `data-v-${id}`;
  const { script, scriptSetup, template } = descriptor;
  const typed = (scriptSetup ?? script)?.lang === 'ts';
  let js: string;
  if (scriptSetup || script) {
    // En TypeScript ou non, esbuild finit le travail
    const compiled = compileScript(descriptor, {
      id,
      isProd: true,
      inlineTemplate: !!scriptSetup,
      genDefaultAs: '__view',
      templateOptions: {
        scoped,
        id: scope,
        compilerOptions: { scopeId: scoped ? scope : undefined },
      },
    });
    js = compiled.content;
  } else js = 'const __view = {};';
  if (template && !scriptSetup) {
    const compiled = compileTemplate({
      id: scope,
      filename: path,
      source: template.content,
      scoped,
      isProd: true,
      compilerOptions: {
        scopeId: scoped ? scope : undefined,
        ...(typed && { expressionPlugins: ['typescript'] }),
      },
    });
    const [problem] = compiled.errors;
    if (problem)
      throw new SourceError(
        firstLine(problem),
        (lineOf(problem) ?? 1) + template.loc.start.line - 1,
      );
    js += `\n${compiled.code.replace('export function render', 'function __render')}\n__view.render = __render;`;
  }
  // En production, Vue ne dit rien d'une balise inconnue : elle ne s'afficherait pas, sans un mot
  const [, unknown] = [...js.matchAll(/_resolveComponent\("([^"]+)"/g)].find(
    ([, name]) => !KNOWN.has(pascal(name!)),
  ) ?? [null, null];
  if (unknown)
    throw new SourceError(
      `<${unknown}> n’existe pas : importe ce composant, ou prends-en un du kit.`,
      lineIn(source, `<${unknown}`),
    );
  const css = descriptor.styles
    .map((style) => {
      if (style.lang && style.lang !== 'css')
        throw new SourceError(
          'Écris les styles en CSS simple, sans « lang ».',
          style.loc.start.line,
        );
      const compiled = compileStyle({
        id: scope,
        filename: path,
        source: style.content,
        scoped: !!style.scoped,
      });
      const [problem] = compiled.errors;
      if (problem) throw new SourceError(firstLine(problem), style.loc.start.line);
      return compiled.code;
    })
    .join('\n');
  js += `\n${scoped ? `__view.__scopeId = ${JSON.stringify(scope)};\n` : ''}__view.__name ??= ${JSON.stringify(path)};\nexport default __view;`;
  return { js, css };
}
const pascal = (name: string) =>
  name.replace(/(?:^|-)([a-zA-Z])/g, (_, letter: string) => letter.toUpperCase());
const lineIn = (source: string, text: string): number | null => {
  const at = source.indexOf(text);
  return at < 0 ? null : source.slice(0, at).split('\n').length;
};

const LOADERS: Record<string, Loader> = {
  ts: 'ts',
  js: 'js',
  json: 'json',
  css: 'css',
  svg: 'dataurl',
  md: 'text',
};

/** `side` : ce qu'on peut importer, et d'où ça vient */
function moduleFiles(files: AppFiles, side: 'ui' | 'server', entry: string): Plugin {
  const names = side === 'ui' ? KIT_NAMES : SERVER_NAMES;
  const styles = new Map<string, string>();
  return {
    name: 'decroche',
    setup(compiler) {
      compiler.onResolve({ filter: /.*/ }, ({ path, importer, kind }) => {
        if (path === ENTRY) return { path, namespace: 'entry' };
        if (kind === 'url-token' || kind === 'import-rule')
          return path.startsWith('data:')
            ? { path, external: true }
            : { errors: [{ text: `Les styles ne chargent rien de l’extérieur : ${path}` }] };
        if (path === 'decroche') return { path, namespace: 'kit' };
        if (path === 'vue') {
          if (side === 'ui') return { path, external: true };
          return {
            errors: [{ text: 'Le fichier serveur n’a pas d’interface : pas de « vue » ici.' }],
          };
        }
        if (styles.has(path)) return { path, namespace: 'style' };
        if (!/^[./]/.test(path))
          return {
            errors: [
              {
                text: `« ${path} » ne s’importe pas ici. Un module a « vue », « decroche » et ses propres fichiers.`,
              },
            ],
          };
        const base = joined(importer, path);
        const found =
          base === null
            ? undefined
            : EXTENSIONS.map((end) => base + end).find((file) => file in files);
        return found
          ? { path: found, namespace: 'app' }
          : { errors: [{ text: `« ${path} » n’existe pas dans ce module.` }] };
      });
      compiler.onLoad({ filter: /.*/, namespace: 'entry' }, () => ({
        contents: entry,
        loader: 'js',
      }));
      // Chaque nom est écrit : un nom qui n'existe pas se voit à la compilation, avec sa ligne
      compiler.onLoad({ filter: /.*/, namespace: 'kit' }, () => ({
        contents: `const kit = globalThis.__decroche;\n${names.map((name) => `export const ${name} = kit.${name};`).join('\n')}`,
        loader: 'js',
      }));
      compiler.onLoad({ filter: /.*/, namespace: 'style' }, ({ path }) => ({
        contents: styles.get(path)!,
        loader: 'css',
      }));
      compiler.onLoad({ filter: /.*/, namespace: 'app' }, ({ path }): OnLoadResult => {
        const source = files[path]!;
        const type = path.split('.').at(-1)!;
        if (type !== 'vue') return { contents: source, loader: LOADERS[type] ?? 'text' };
        if (side === 'server')
          return {
            errors: [{ text: 'Le fichier serveur n’a pas d’interface : pas de .vue ici.' }],
          };
        try {
          const { js, css } = compileVue(path, source);
          const sheet = `decroche:style:${path}`;
          if (css.trim()) styles.set(sheet, css);
          return {
            contents: css.trim() ? `import ${JSON.stringify(sheet)};\n${js}` : js,
            loader: 'ts',
          };
        } catch (error) {
          return {
            errors: [
              {
                text: firstLine(error),
                location: {
                  file: path,
                  line: error instanceof SourceError ? (error.line ?? 0) : (lineOf(error) ?? 0),
                },
              },
            ],
          };
        }
      });
    },
  };
}

const toErrors = (messages: readonly Message[]): CodeError[] =>
  messages.slice(0, 12).map(({ text, location }) => ({
    file: location?.file.replace(/^(?:app|entry|kit|style):/, '') ?? 'module.json',
    line: location?.line || null,
    message: /^No matching export in "kit:decroche" for import "(.+)"$/.test(text)
      ? `« ${/import "(.+)"$/.exec(text)![1]} » n’est pas dans « decroche ».`
      : text,
  }));

async function bundle(
  files: AppFiles,
  side: 'ui' | 'server',
  entry: string,
): Promise<{ js: string; css: string; errors: CodeError[] }> {
  try {
    const result = await build({
      entryPoints: { out: ENTRY },
      outdir: '/out',
      bundle: true,
      write: false,
      logLevel: 'silent',
      charset: 'utf8',
      format: side === 'ui' ? 'cjs' : 'iife',
      target: 'es2022',
      legalComments: 'none',
      define: { 'process.env.NODE_ENV': '"production"' },
      plugins: [moduleFiles(files, side, entry)],
      // Un tsconfig du disque n'a rien à dire ici
      tsconfigRaw: {
        compilerOptions: { verbatimModuleSyntax: false, useDefineForClassFields: true },
      },
    });
    const text = (end: string) =>
      result.outputFiles.find(({ path }) => path.endsWith(end))?.text ?? '';
    return { js: text('.js'), css: text('.css'), errors: [] };
  } catch (error) {
    const messages = (error as { errors?: Message[] }).errors;
    if (!messages) throw error;
    return { js: '', css: '', errors: toErrors(messages) };
  }
}

/** Écouter sans le droit de lire ne ferait rien, sans un mot : c'est dit ici, avec la ligne */
const LISTENS = /(?<![\w.$])on\(\s*(['"`])([\w.-]+)\1/g;
const deafTo = (files: AppFiles, { permissions }: AppManifest): CodeError[] =>
  Object.entries(files)
    .filter(([path]) => /\.(?:vue|ts|js)$/.test(path))
    .flatMap(([file, source]) =>
      [...source.matchAll(LISTENS)].flatMap(({ index, 2: name }) => {
        const wanted = eventPermission(name!);
        if (!wanted || permissions.includes(wanted)) return [];
        return {
          file,
          line: source.slice(0, index).split('\n').length,
          message: `Pour écouter « ${name} », ajoute « ${wanted} » aux permissions de module.json.`,
        };
      }),
    );

/** Une clé écrite dans une page serait refusée à l'usage : autant le dire tout de suite */
const secretsOnPages = (files: AppFiles, { secrets }: AppManifest): CodeError[] =>
  Object.entries(files)
    .filter(([path]) => path.endsWith('.vue'))
    .flatMap(([file, source]) =>
      secrets
        .filter(({ name }) => source.includes(`{{${name}}}`))
        .map(({ name }) => ({
          file,
          line: lineIn(source, `{{${name}}}`),
          message: PAGE_SECRET,
        })),
    );

/** `locales/fr.json`, `locales/en.json` : { "le texte écrit dans le module": "sa traduction" } */
function readTexts(files: AppFiles): { texts: LocaleTexts; errors: CodeError[] } {
  const texts: LocaleTexts = {};
  const errors: CodeError[] = [];
  for (const locale of ['fr', 'en'] as const) {
    const file = `locales/${locale}.json`;
    if (files[file] === undefined) continue;
    try {
      const value = JSON.parse(files[file]) as Record<string, unknown> | null;
      if (
        !value ||
        Array.isArray(value) ||
        Object.values(value).some((text) => typeof text !== 'string')
      )
        throw new Error();
      texts[locale] = value as Record<string, string>;
    } catch {
      errors.push({
        file,
        line: null,
        message: 'Écris un objet JSON : { "texte du module": "sa traduction" }.',
      });
    }
  }
  return { texts: texts.fr ? { ...texts, en: backFromFrench(texts) } : texts, errors };
}

/** Trop de fichiers, trop lourd : la raison, ou null */
export function filesProblem(files: AppFiles): string | null {
  const sizes = Object.values(files).map((text) => Buffer.byteLength(text));
  if (sizes.length > LIMITS.files) return `Un module a ${LIMITS.files} fichiers au plus.`;
  if (sizes.some((size) => size > LIMITS.fileBytes)) return 'Un de ces fichiers est trop lourd.';
  return sizes.reduce((sum, size) => sum + size, 0) > LIMITS.totalBytes
    ? 'Ce module est trop lourd.'
    : null;
}

export async function compile(files: AppFiles): Promise<Compiled> {
  const { manifest, errors } = readManifest(files);
  if (!manifest || errors.length) return { manifest, code: null, server: null, errors };
  const views = [
    ...manifest.pages.map(({ path, file }) => ({ key: `page:${path}`, file })),
    ...(manifest.client ? [{ key: 'client', file: manifest.client.file }] : []),
    ...(manifest.found ? [{ key: 'found', file: manifest.found.file }] : []),
    ...(manifest.sale ? [{ key: 'sale', file: manifest.sale.file }] : []),
  ];
  const entry = `${views.map(({ file }, at) => `import V${at} from ${JSON.stringify(`./${file}`)};`).join('\n')}
export const views = { ${views.map(({ key }, at) => `${JSON.stringify(key)}: V${at}`).join(', ')} };`;
  const serverFile = SERVER_FILES.find((file) => file in files);
  const [ui, server] = await Promise.all([
    bundle(files, 'ui', entry),
    serverFile ? bundle(files, 'server', `import ${JSON.stringify(`./${serverFile}`)};`) : null,
  ]);
  const { texts, errors: textErrors } = readTexts(files);
  const misused = [...deafTo(files, manifest), ...secretsOnPages(files, manifest), ...textErrors];
  const all = [...ui.errors, ...(server?.errors ?? []), ...misused];
  return {
    manifest: texts.fr ? inFrench(manifest, texts.fr) : manifest,
    code:
      ui.errors.length || misused.length
        ? null
        : { js: ui.js, css: ui.css, permissions: manifest.permissions, texts },
    server: server && !server.errors.length ? server.js : null,
    errors: all,
  };
}

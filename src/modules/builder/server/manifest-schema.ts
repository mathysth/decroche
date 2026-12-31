/** `module.json`, vérifié à chaque compilation. Les messages se lisent par la personne et par l'IA qui corrige. */
import {
  CORE_PERMISSIONS,
  RECORD_FIELD_TYPES,
  RECORD_SECTIONS,
  SPACE_CATEGORIES,
  tradeProblem,
  z,
  type ModuleSetting,
} from '../../../sdk/server.js';

import {
  APP_CONDITIONS,
  isFilePath,
  type AppFiles,
  type AppManifest,
  type CodeError,
} from '../shared/app.js';

const Name = z.string().trim().min(1).max(60);
const File = z.string().refine(isFilePath, 'ce chemin n’est pas valable');
const Label = z.string().trim().min(1).max(60);
export const CollectionName = z
  .string()
  .regex(/^[a-z][A-Za-z0-9_-]{0,39}$/, 'un nom en lettres, « visites »');
const SettingBase = {
  key: z.string().regex(/^[a-z][A-Za-z0-9]{0,39}$/, 'une clé en lettres et chiffres, « maCle »'),
  label: z.string().trim().min(1).max(80),
  help: z.string().max(200).optional(),
};
const Setting = z.discriminatedUnion('type', [
  z.object({ ...SettingBase, type: z.literal('text'), default: z.string().max(300).optional() }),
  z.object({
    ...SettingBase,
    type: z.literal('longtext'),
    default: z.string().max(4000).optional(),
  }),
  z.object({
    ...SettingBase,
    type: z.literal('number'),
    default: z.number(),
    min: z.number().optional(),
    max: z.number().optional(),
    unit: z.string().max(12).optional(),
  }),
  z.object({ ...SettingBase, type: z.literal('boolean'), default: z.boolean() }),
  z.object({
    ...SettingBase,
    type: z.literal('choice'),
    default: z.string(),
    choices: z
      .array(z.object({ value: z.string().min(1).max(60), label: z.string().min(1).max(80) }))
      .min(2)
      .max(20),
  }),
]);
const unique = <T>(items: readonly T[], key: (item: T) => string) =>
  new Set(items.map(key)).size === items.length;

const Text = (max: number) => z.string().trim().min(1).max(max);
/** Les motifs du métier se lisent sur tous les clients : un motif cassé arrêterait la liste */
const Pattern = Text(300).refine((pattern) => {
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}, 'ce motif ne se lit pas');
const KindId = z.string().regex(/^(?!my-)[a-z][a-z0-9_-]{0,39}$/, 'en minuscules, « restaurant »');
/** Écrit tel quel dans la demande à OpenStreetMap ou à une autre base */
const Tag = z
  .string()
  .regex(/^[\w:-]{1,60}[=~][^"\\\n;[\]]{1,200}$/, 'un tag, « amenity=restaurant »');
const Category = z.string().regex(/^[^"'\\\n;]{1,80}$/, 'une catégorie, sans guillemet');
const TradeSchema = z
  .strictObject({
    kinds: z
      .array(
        z.strictObject({
          id: KindId,
          label: Label,
          plural: Label,
          about: Text(300),
          usual: z.boolean().optional(),
          sized: Text(80).includes('{seats}').optional(),
          opening: Text(300).optional(),
          words: z.strictObject({ fr: Pattern, en: Pattern }).optional(),
          sections: z.array(z.enum(RECORD_SECTIONS)).max(RECORD_SECTIONS.length).optional(),
        }),
      )
      .max(20)
      .refine((kinds) => unique(kinds, ({ id }) => id), 'deux types ont le même nom')
      .optional(),
    fields: z
      .array(
        z.strictObject({
          key: z.string(),
          label: Label,
          type: z.enum(RECORD_FIELD_TYPES),
          unit: Text(20).optional(),
          choices: z.array(Text(80)).max(30).optional(),
          ask: Text(300).optional(),
        }),
      )
      .max(30)
      .refine((fields) => unique(fields, ({ key }) => key), 'deux champs ont le même nom')
      .optional(),
    fit: z
      .strictObject({
        label: Text(200),
        description: Text(400),
        short: Text(120),
        no: Text(120),
        unclear: Text(120),
        check: Text(200),
        outOfScope: Text(120),
      })
      .optional(),
    columns: z
      .array(
        z.strictObject({
          key: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, 'en minuscules, « capacite »'),
          label: Label,
          description: Text(400),
          always: z.boolean().optional(),
          kinds: z.array(KindId).max(20).optional(),
          matches: Pattern.optional(),
        }),
      )
      .max(12)
      .optional(),
    examples: z.array(Text(300)).max(8).optional(),
    targets: z
      .array(
        z.strictObject({
          id: KindId,
          label: Label,
          hint: z.string().trim().max(160).optional(),
          entityType: KindId,
          words: z.array(Text(80)).max(20).optional(),
          naf: z
            .array(
              z.strictObject({
                code: z.string().regex(/^\d{2}\.\d{2}[A-Z]$/, 'un code NAF, « 56.10A »'),
                label: z.string().trim().max(160).optional(),
                keywords: z.array(Text(80)).max(20).optional(),
              }),
            )
            .max(20)
            .optional(),
          osm: z.array(Tag).max(20).optional(),
          overture: z
            .array(z.string().regex(/^[a-z0-9_]{1,80}$/))
            .max(20)
            .optional(),
          foursquare: z.array(Category).max(20).optional(),
          google: Category.optional(),
          enabledByDefault: z.boolean().optional(),
        }),
      )
      .max(40)
      .refine((targets) => unique(targets, ({ id }) => id), 'deux lieux ont le même nom')
      .optional(),
    exclude: z
      .array(
        z.strictObject({
          kind: KindId.optional(),
          words: z.array(Text(80)).min(1).max(40),
          reason: Text(120),
        }),
      )
      .max(20)
      .optional(),
  })
  .superRefine(({ kinds = [], fields = [] }, context) => {
    const problem = tradeProblem({
      kinds,
      recordFields: [{ moduleId: 'trade', name: 'trade', fields }],
    });
    if (problem) context.addIssue({ code: 'custom', message: problem });
  });

export const ManifestSchema = z.strictObject({
  name: Name,
  description: z.string().trim().max(300).default(''),
  icon: z.string().max(30).default('grid'),
  category: z.enum(SPACE_CATEGORIES).optional(),
  adminOnly: z.boolean().optional(),
  pages: z
    .array(
      z.strictObject({
        path: z
          .string()
          .regex(/^(?:[a-z0-9]+(?:-[a-z0-9]+)*)?$/, 'minuscules, chiffres et tirets, ou vide')
          .max(40)
          .default(''),
        label: Label,
        file: File,
        icon: z.string().max(30).optional(),
        menu: z.boolean().optional(),
        when: z.enum(APP_CONDITIONS).optional(),
        after: z.string().max(60).optional(),
        words: z.string().trim().max(200).optional(),
        adminOnly: z.boolean().optional(),
      }),
    )
    .max(20)
    .default([])
    .refine((pages) => unique(pages, ({ path }) => path), 'deux pages ont la même adresse'),
  client: z.strictObject({ label: Label, file: File, tab: z.boolean().optional() }).optional(),
  found: z.strictObject({ label: Label, file: File }).optional(),
  sale: z
    .strictObject({
      label: Label,
      file: File,
      menu: z
        .strictObject({ page: z.string().max(40), label: Label, empty: Label.optional() })
        .optional(),
      journal: z
        .strictObject({
          actions: z.record(z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, 'en minuscules'), Label),
          fields: z.record(
            z.string().trim().min(1).max(80),
            z.strictObject({ label: Label, like: z.string().max(40).optional() }),
          ),
          note: z.string().trim().min(1).max(120).optional(),
        })
        .optional(),
    })
    .optional(),
  clientFields: z
    .array(
      z.strictObject({
        key: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, 'en minuscules, « contrat »'),
        label: Label,
        collection: CollectionName,
        link: z
          .strictObject({ field: z.string().trim().min(1).max(80), collection: CollectionName })
          .optional(),
        value: z.string().trim().min(1).max(80),
        filter: z.boolean().optional(),
        say: z.string().max(80).includes('{name}').optional(),
      }),
    )
    .max(5)
    .default([])
    .refine((fields) => unique(fields, ({ key }) => key), 'deux champs ont le même nom'),
  collections: z
    .record(
      CollectionName,
      z.strictObject({
        about: z.string().trim().max(600).optional(),
        read: z.literal('admin').optional(),
        create: z.literal('admin').optional(),
        update: z.enum(['admin', 'author', 'server']).optional(),
        remove: z.enum(['admin', 'author', 'server']).optional(),
      }),
    )
    .default({}),
  files: z
    .strictObject({
      about: z.string().trim().max(600).optional(),
      team: z.literal('admin').optional(),
      update: z.enum(['admin', 'author']).optional(),
      remove: z.enum(['admin', 'author']).optional(),
    })
    .optional(),
  assistant: z
    .array(
      z.strictObject({
        action: z.string().trim().min(1).max(60),
        label: Label,
        about: z.string().trim().max(300).optional(),
        input: z
          .record(
            z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,59}$/, 'un nom en lettres et chiffres'),
            z.strictObject({
              label: Label,
              about: z.string().trim().max(200).optional(),
              format: z.enum(['money', 'date', 'client']).optional(),
              choices: z.record(z.string().min(1).max(60), Label).optional(),
              optional: z.boolean().optional(),
            }),
          )
          .default({}),
        adminOnly: z.boolean().optional(),
      }),
    )
    .max(20)
    .default([])
    .refine((actions) => unique(actions, ({ action }) => action), 'deux actions ont le même nom'),
  trade: TradeSchema.optional(),
  enabledByDefault: z.boolean().optional(),
  permissions: z
    .array(z.enum(CORE_PERMISSIONS))
    .default([])
    .transform((permissions) => [...new Set(permissions)]),
  hosts: z
    .array(
      z
        .string()
        .toLowerCase()
        .regex(
          /^(?=.{4,253}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/,
          'un nom de site seul, « api.exemple.com »',
        ),
    )
    .max(10)
    .default([])
    .transform((hosts) => [...new Set(hosts)]),
  reads: z
    .array(
      z
        .string()
        .regex(/^[a-z][a-z0-9-]{0,39}$/, 'le nom d’un module dans son adresse, « expenses »'),
    )
    .max(20)
    .default([])
    .transform((ids) => [...new Set(ids)]),
  secrets: z
    .array(
      z.strictObject({
        name: z.string().regex(/^[A-Z][A-Z0-9_]{1,39}$/, 'en majuscules, « CLE_API »'),
        label: Label,
      }),
    )
    .max(10)
    .default([])
    .refine((secrets) => unique(secrets, ({ name }) => name), 'deux secrets ont le même nom'),
  events: z
    .array(
      z.strictObject({
        name: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, 'en minuscules, sans le nom du module'),
        about: z.string().trim().min(1).max(200),
      }),
    )
    .max(30)
    .default([]),
  settings: z.array(Setting).max(20).default([]),
});

export const MANIFEST_FILE = 'module.json';

export function readManifest(files: AppFiles): {
  manifest: AppManifest | null;
  errors: CodeError[];
} {
  const text = files[MANIFEST_FILE];
  const refuse = (message: string, line: number | null = null) => ({
    manifest: null,
    errors: [{ file: MANIFEST_FILE, line, message }],
  });
  if (text === undefined) return refuse('Ce fichier manque : il donne le nom et les pages.');
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    const at = /position (\d+)/.exec(String(error))?.[1];
    return refuse(
      `Ce n’est pas du JSON valable : ${error instanceof Error ? error.message : ''}`,
      at ? text.slice(0, Number(at)).split('\n').length : null,
    );
  }
  const parsed = ManifestSchema.safeParse(value);
  if (!parsed.success)
    return {
      manifest: null,
      errors: parsed.error.issues.map((issue) => ({
        file: MANIFEST_FILE,
        line: null,
        message: `${issue.path.join('.') || 'module'} : ${issue.message}`,
      })),
    };
  const manifest = {
    ...parsed.data,
    settings: parsed.data.settings as ModuleSetting[],
  } as AppManifest;
  const { pages, client, found, sale } = manifest;
  const views = [...pages, ...[client, found, sale].filter((view) => view !== undefined)];
  const absent = views.filter(({ file }) => files[file] === undefined);
  if (sale?.menu && !pages.some(({ path }) => path === sale.menu!.page))
    return refuse(`sale.menu ouvre « ${sale.menu.page} », qui n’est pas dans pages.`);
  return {
    manifest,
    errors: absent.map(({ file }) => ({
      file: MANIFEST_FILE,
      line: null,
      message: `« ${file} » n’existe pas.`,
    })),
  };
}

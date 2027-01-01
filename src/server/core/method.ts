/** Une méthode du core : son nom, le droit qu'elle demande, ce qu'elle vérifie à l'entrée, ce qu'elle rend */
import { z } from 'zod';

import type { CoreMethodInfo, CorePermission } from '../../shared/core.js';
import type { FileRules } from '../../shared/files.js';
import { AppError } from '../lib/errors.js';

/** Celui qui appelle. Les droits de la personne connectée s'ajoutent toujours : ils sont dans le compte en cours. */
export interface CoreCaller {
  /** Le module, pour dire qui a agi et compter ce qu'il dépense */
  moduleId: string;
  can: (permission: CorePermission) => boolean;
  /** L'appel vient de son `server.js`, pas d'une page où quelqu'un vient de cliquer */
  fromServer?: boolean;
  /** Ce que le module réserve de ses fichiers, quand c'est une page qui appelle */
  fileRules?: FileRules;
}

/** The same for every list: beyond it, `offset` gives the rest */
export const MAX_LIST = 10_000;

export interface CoreMethod<C extends CoreCaller = CoreCaller> {
  name: string;
  about: string;
  permission: CorePermission | null;
  /** Il lui faut la personne devant l'écran : refusée à `server.js` */
  pageOnly?: true;
  input: z.ZodType;
  /** Écrit comme en TypeScript */
  returns: string;
  run: (input: never, caller: C) => unknown;
}

/** Garde le type de l'entrée : `run` reçoit ce que `input` a vérifié */
export const defineMethod = <S extends z.ZodType, C extends CoreCaller = CoreCaller>(
  method: Omit<CoreMethod<C>, 'input' | 'run'> & {
    input: S;
    run: (input: z.infer<S>, caller: C) => unknown;
  },
): CoreMethod<C> => method as unknown as CoreMethod<C>;

/** Appelle une méthode. Une erreur attendue se lit telle quelle par la personne comme par l'auteur du module. */
export async function callMethod<C extends CoreCaller>(
  methods: ReadonlyMap<string, CoreMethod<C>>,
  name: string,
  input: unknown,
  caller: C,
): Promise<unknown> {
  const method = methods.get(name);
  if (!method) throw new AppError(`Le core n’a pas de méthode « ${name} ».`, 422);
  if (method.permission && !caller.can(method.permission))
    throw new AppError(
      `Ce module n’a pas le droit « ${method.permission} ». Ajoute-le à permissions dans module.json, puis accepte-le.`,
      403,
    );
  if (method.pageOnly && caller.fromServer)
    throw new AppError(`core.${name} s’appelle depuis une page, pas depuis server.js.`, 422);
  const parsed = method.input.safeParse(input ?? {});
  if (!parsed.success)
    throw new AppError(
      `core.${name} : ${parsed.error.issues
        .slice(0, 3)
        .map((issue) => `${issue.path.join('.') || 'entrée'}, ${issue.message}`)
        .join(' ; ')}`,
      422,
    );
  return method.run(parsed.data as never, caller);
}

/* ---- La description, tirée du schéma : elle ne peut pas mentir ------------------------------------------------------ */

interface JsonSchema {
  type?: string | string[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  enum?: unknown[];
  const?: unknown;
  anyOf?: JsonSchema[];
  additionalProperties?: JsonSchema | boolean;
  description?: string;
  default?: unknown;
  maximum?: number;
  maxItems?: number;
}

/** What the core refuses is readable before the call, not in an error afterwards */
function boundsText({ maximum, maxItems }: JsonSchema): string | false {
  if (maxItems !== undefined) return `${maxItems} au plus`;
  return maximum !== undefined && maximum < Number.MAX_SAFE_INTEGER && `${maximum} au plus`;
}

function typeText(schema: JsonSchema): string {
  if (schema.const !== undefined) return JSON.stringify(schema.const);
  if (schema.enum) return schema.enum.map((value) => JSON.stringify(value)).join(' | ');
  if (schema.anyOf) return [...new Set(schema.anyOf.map(typeText))].join(' | ');
  if (Array.isArray(schema.type)) return schema.type.join(' | ');
  switch (schema.type) {
    case 'object': {
      const fields = Object.entries(schema.properties ?? {});
      if (!fields.length)
        return typeof schema.additionalProperties === 'object'
          ? `Record<string, ${typeText(schema.additionalProperties)}>`
          : 'Record<string, any>';
      return `{ ${fields
        .map(([key, field]) => {
          const optional = !schema.required?.includes(key) || field.default !== undefined;
          const about = [
            field.description,
            boundsText(field),
            field.default !== undefined && `${JSON.stringify(field.default)} par défaut`,
          ]
            .filter(Boolean)
            .join(', ');
          return `${key}${optional ? '?' : ''}: ${typeText(field)}${about ? ` /* ${about} */` : ''}`;
        })
        .join('; ')} }`;
    }
    case 'array': {
      const item = typeText(schema.items ?? {});
      return item.includes(' | ') ? `(${item})[]` : `${item}[]`;
    }
    case 'integer':
      return 'number';
    case undefined:
      return 'any';
    default:
      return schema.type;
  }
}

export const methodInfo = <C extends CoreCaller>({
  name,
  about,
  permission,
  input,
  returns,
  pageOnly,
}: CoreMethod<C>): CoreMethodInfo => ({
  name,
  about: pageOnly ? `${about} Dans une page seulement.` : about,
  permission,
  input: typeText(z.toJSONSchema(input, { io: 'input', unrepresentable: 'any' }) as JsonSchema),
  returns,
});

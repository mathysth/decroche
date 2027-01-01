/**
 * Pure logic of OpenAI calls: strict JSON schema for Structured Outputs, billed tokens, and URL provenance (searches
 * run, pages opened, citations) in the format lead search expects. No runtime dependency on the SDK: tested in
 * openai-logic.spec.ts.
 *
 * Strict mode rules (https://developers.openai.com/api/docs/guides/structured-outputs): object root (no anyOf at the
 * root), additionalProperties: false and all fields in required for every object, null added to a nullable enum, at
 * most 10 nesting levels and 1,000 enum values. Bounds (length, minimum…) are removed: the response is then revalidated
 * with zod, as for Claude.
 */
import type { TokenUsage } from '../budget/pricing.js';
import type { SearchQueryResult } from './web-content.js';

type Json = Record<string, unknown>;

/** Keywords kept; the others (bounds, format, $schema, default…) are removed */
const KEPT_KEYWORDS = new Set([
  'type',
  'properties',
  'required',
  'additionalProperties',
  'items',
  'enum',
  'const',
  'anyOf',
  'description',
  '$defs',
  '$ref',
]);

export const STRICT_MAX_DEPTH = 10;
export const STRICT_MAX_ENUM_VALUES = 1000;

export class StrictSchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StrictSchemaError';
  }
}

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** JSON schema (zod → JSON Schema, or handwritten) → schema accepted by OpenAI's strict mode */
export function toStrictJsonSchema(schema: unknown): Json {
  if (!isObject(schema)) throw new StrictSchemaError('Schéma : objet attendu');
  if ('anyOf' in schema) throw new StrictSchemaError('Schéma : anyOf refusé à la racine');
  if (schema.type !== 'object')
    throw new StrictSchemaError('Schéma : la racine doit être un objet');
  let enumValues = 0;

  const visit = (node: unknown, depth: number): unknown => {
    if (!isObject(node)) return node;
    if (depth > STRICT_MAX_DEPTH)
      throw new StrictSchemaError(`Schéma : plus de ${STRICT_MAX_DEPTH} niveaux d'imbrication`);
    const out: Json = {};
    for (const [key, value] of Object.entries(node)) {
      if (!KEPT_KEYWORDS.has(key)) continue;
      if (key === 'properties' && isObject(value)) {
        out.properties = Object.fromEntries(
          Object.entries(value).map(([name, child]) => [name, visit(child, depth + 1)]),
        );
      } else if (key === '$defs' && isObject(value)) {
        out.$defs = Object.fromEntries(
          Object.entries(value).map(([name, child]) => [name, visit(child, depth)]),
        );
      } else if (key === 'items') {
        out.items = visit(value, depth + 1);
      } else if (key === 'anyOf' && Array.isArray(value)) {
        out.anyOf = value.map((child) => visit(child, depth));
      } else if (key === 'enum' && Array.isArray(value)) {
        out.enum = [...value];
      } else {
        out[key] = value;
      }
    }
    const types = Array.isArray(out.type) ? out.type : [out.type];
    if (types.includes('object') || isObject(out.properties)) {
      const properties = isObject(out.properties) ? out.properties : {};
      out.properties = properties;
      out.required = Object.keys(properties);
      out.additionalProperties = false;
    }
    if (Array.isArray(out.enum)) {
      if (types.includes('null') && !out.enum.includes(null)) out.enum.push(null);
      enumValues += out.enum.length;
    }
    return out;
  };

  const result = visit(schema, 1) as Json;
  if (enumValues > STRICT_MAX_ENUM_VALUES)
    throw new StrictSchemaError(`Schéma : plus de ${STRICT_MAX_ENUM_VALUES} valeurs d'enum`);
  return result;
}

/** usage of a Responses API response (useful fields only) */
export interface OpenAiUsageLike {
  input_tokens: number;
  output_tokens: number;
  input_tokens_details?: {
    cached_tokens?: number | null;
    cache_write_tokens?: number | null;
  } | null;
}

/**
 * Billed tokens: input_tokens includes tokens read from the cache and those written to the cache
 * (https://developers.openai.com/api/docs/guides/prompt-caching); output_tokens includes reasoning.
 */
export function openaiTokenUsage(
  usage: OpenAiUsageLike | null | undefined,
  webSearchCalls = 0,
): TokenUsage {
  const input = usage?.input_tokens ?? 0;
  const cacheRead = Math.max(0, usage?.input_tokens_details?.cached_tokens ?? 0);
  const cacheWrite = Math.max(0, usage?.input_tokens_details?.cache_write_tokens ?? 0);
  return {
    inputTokens: Math.max(0, input - cacheRead - cacheWrite),
    outputTokens: usage?.output_tokens ?? 0,
    cacheWriteTokens: cacheWrite,
    cacheReadTokens: cacheRead,
    webSearchRequests: webSearchCalls,
  };
}

/** Useful output items (web_search_call, message); the others are ignored */
export interface OpenAiOutputItemLike {
  type: string;
  action?: {
    type?: string;
    query?: string | null;
    queries?: string[] | null;
    sources?: { url?: string | null }[] | null;
    url?: string | null;
  } | null;
  content?:
    { type?: string; annotations?: { type?: string; url?: string | null }[] | null }[] | null;
}

/** Billed web search calls: each web_search_call item (search, page opening, search within a page) */
export function countWebSearchCalls(output: readonly OpenAiOutputItemLike[]): number {
  return output.filter((item) => item.type === 'web_search_call').length;
}

export interface OpenAiProvenance {
  seenUrls: string[];
  queries: SearchQueryResult[];
  fetchedUrls: string[];
}

/**
 * URLs actually seen: search sources (include “web_search_call.action.sources”), opened pages (open_page, find_in_page)
 * and url_citation citations in the text. Opened pages play the role of the pages read by web_fetch with Claude.
 */
export function collectOpenAiProvenance(output: readonly OpenAiOutputItemLike[]): OpenAiProvenance {
  const seenUrls: string[] = [];
  const queries: SearchQueryResult[] = [];
  const fetchedUrls: string[] = [];
  for (const item of output) {
    if (item.type === 'web_search_call' && item.action) {
      const action = item.action;
      if (action.type === 'search') {
        const urls = (action.sources ?? [])
          .map((source) => source.url?.trim() ?? '')
          .filter((url) => url !== '');
        seenUrls.push(...urls);
        const texts = [...(action.queries ?? []), ...(action.query ? [action.query] : [])]
          .map((query) => query.trim())
          .filter((query) => query !== '');
        for (const query of new Set(texts)) queries.push({ query, urls: [...urls] });
      } else if ((action.type === 'open_page' || action.type === 'find_in_page') && action.url) {
        seenUrls.push(action.url);
        fetchedUrls.push(action.url);
      }
    } else if (item.type === 'message') {
      for (const part of item.content ?? []) {
        for (const annotation of part.annotations ?? []) {
          if (annotation.type === 'url_citation' && annotation.url) seenUrls.push(annotation.url);
        }
      }
    }
  }
  return { seenUrls, queries, fetchedUrls: [...new Set(fetchedUrls)] };
}

/** Requested reasoning effort: GPT-5 and later models (and the o-series) accept it; other models don't */
export function supportsReasoningEffort(model: string): boolean {
  return /^(gpt-[5-9]|gpt-\d{2,}|o\d)/.test(model);
}

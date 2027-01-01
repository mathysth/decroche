import { describe, expect, it } from 'vitest';

import '../../../testing/trade.js';
import { z } from 'zod';

import { extractionSchema } from '../extractor/schema.js';
import {
  collectOpenAiProvenance,
  countWebSearchCalls,
  openaiTokenUsage,
  StrictSchemaError,
  supportsReasoningEffort,
  toStrictJsonSchema,
} from './openai-logic.js';

type Node = Record<string, unknown>;

/** Checks the strict mode rules across the whole tree */
function assertStrict(node: unknown): void {
  if (Array.isArray(node)) return node.forEach(assertStrict);
  if (typeof node !== 'object' || node === null) return;
  const n = node as Node;
  if (n.properties) {
    expect(n.additionalProperties).toBe(false);
    expect(n.required).toEqual(Object.keys(n.properties as Node));
  }
  for (const key of ['minimum', 'maximum', 'maxLength', 'minLength', '$schema', 'format']) {
    expect(n).not.toHaveProperty(key);
  }
  Object.values(n).forEach(assertStrict);
}

describe('toStrictJsonSchema', () => {
  it('rend le schéma d’extraction conforme au mode strict', () => {
    const schema = toStrictJsonSchema(z.toJSONSchema(extractionSchema()));
    assertStrict(schema);
    expect(schema.type).toBe('object');
  });

  it('met tous les champs dans required et ajoute null à un enum nullable', () => {
    const schema = toStrictJsonSchema({
      type: 'object',
      properties: {
        a: { type: 'string', maxLength: 3 },
        b: { type: ['string', 'null'], enum: ['x', 'y'] },
        c: { type: 'object', properties: { d: { type: 'integer', minimum: 0 } } },
      },
      required: ['a'],
    });
    expect(schema).toEqual({
      type: 'object',
      properties: {
        a: { type: 'string' },
        b: { type: ['string', 'null'], enum: ['x', 'y', null] },
        c: {
          type: 'object',
          properties: { d: { type: 'integer' } },
          required: ['d'],
          additionalProperties: false,
        },
      },
      required: ['a', 'b', 'c'],
      additionalProperties: false,
    });
  });

  it('refuse une racine qui n’est pas un objet ou un anyOf à la racine', () => {
    expect(() => toStrictJsonSchema({ type: 'array', items: {} })).toThrow(StrictSchemaError);
    expect(() => toStrictJsonSchema({ anyOf: [{ type: 'object' }] })).toThrow(StrictSchemaError);
  });

  it('refuse plus de 10 niveaux d’imbrication', () => {
    let node: Node = { type: 'string' };
    for (let i = 0; i < 11; i += 1) node = { type: 'object', properties: { x: node } };
    expect(() => toStrictJsonSchema(node)).toThrow(StrictSchemaError);
  });
});

describe('openaiTokenUsage', () => {
  it('retire du total les jetons lus et écrits dans le cache', () => {
    expect(
      openaiTokenUsage(
        {
          input_tokens: 15_000,
          output_tokens: 800,
          input_tokens_details: { cached_tokens: 12_000, cache_write_tokens: 1_000 },
        },
        2,
      ),
    ).toEqual({
      inputTokens: 2_000,
      outputTokens: 800,
      cacheReadTokens: 12_000,
      cacheWriteTokens: 1_000,
      webSearchRequests: 2,
    });
  });

  it('accepte un usage absent', () => {
    expect(openaiTokenUsage(undefined)).toEqual({
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      webSearchRequests: 0,
    });
  });
});

describe('collectOpenAiProvenance', () => {
  const output = [
    {
      type: 'web_search_call',
      action: {
        type: 'search',
        queries: ['studio répétition Lyon', 'local de répète Lyon'],
        sources: [{ url: 'https://a.fr/' }, { url: 'https://b.fr/studios' }],
      },
    },
    { type: 'web_search_call', action: { type: 'open_page', url: 'https://a.fr/tarifs' } },
    { type: 'web_search_call', action: { type: 'open_page', url: 'https://a.fr/tarifs' } },
    { type: 'reasoning' },
    {
      type: 'message',
      content: [
        {
          type: 'output_text',
          annotations: [
            { type: 'url_citation', url: 'https://c.fr/' },
            { type: 'file_citation', url: null },
          ],
        },
      ],
    },
    { type: 'function_call' },
  ];

  it('rassemble les sources, les pages ouvertes et les citations', () => {
    const provenance = collectOpenAiProvenance(output);
    expect(provenance.seenUrls).toEqual([
      'https://a.fr/',
      'https://b.fr/studios',
      'https://a.fr/tarifs',
      'https://a.fr/tarifs',
      'https://c.fr/',
    ]);
    expect(provenance.queries).toEqual([
      { query: 'studio répétition Lyon', urls: ['https://a.fr/', 'https://b.fr/studios'] },
      { query: 'local de répète Lyon', urls: ['https://a.fr/', 'https://b.fr/studios'] },
    ]);
    expect(provenance.fetchedUrls).toEqual(['https://a.fr/tarifs']);
  });

  it('compte chaque appel à la recherche web', () => {
    expect(countWebSearchCalls(output)).toBe(3);
  });

  it('lit l’ancien champ query', () => {
    expect(
      collectOpenAiProvenance([
        { type: 'web_search_call', action: { type: 'search', query: ' studios Paris ' } },
      ]).queries,
    ).toEqual([{ query: 'studios Paris', urls: [] }]);
  });
});

describe('supportsReasoningEffort', () => {
  it('reconnaît les modèles qui raisonnent', () => {
    expect(supportsReasoningEffort('gpt-6.2-sol')).toBe(true);
    expect(supportsReasoningEffort('gpt-5.4-mini')).toBe(true);
    expect(supportsReasoningEffort('o4-mini')).toBe(true);
    expect(supportsReasoningEffort('gpt-4o-mini')).toBe(false);
  });
});

import type Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';

import { collectFetchedUrls, collectSearchQueries, collectUrls } from './web-content.js';

describe('collectUrls', () => {
  it('picks up the search results, the pages read and the citations, not the errors', () => {
    const content = [
      {
        type: 'web_search_tool_result',
        tool_use_id: 's1',
        caller: { type: 'direct' },
        content: [
          {
            type: 'web_search_result',
            url: 'https://a.fr',
            title: 'A',
            encrypted_content: 'x',
            page_age: null,
          },
        ],
      },
      {
        type: 'web_search_tool_result',
        tool_use_id: 's2',
        caller: { type: 'direct' },
        content: { type: 'web_search_tool_result_error', error_code: 'max_uses_exceeded' },
      },
      {
        type: 'web_fetch_tool_result',
        tool_use_id: 'f1',
        caller: { type: 'direct' },
        content: {
          type: 'web_fetch_result',
          url: 'https://b.fr/contact',
          retrieved_at: null,
          content: {},
        },
      },
      {
        type: 'text',
        text: 'Studio C',
        citations: [
          {
            type: 'web_search_result_location',
            url: 'https://c.fr',
            title: 'C',
            encrypted_index: 'y',
            cited_text: 'Studio C',
          },
        ],
      },
    ] as unknown as Anthropic.ContentBlock[];
    expect(collectUrls(content)).toEqual(['https://a.fr', 'https://b.fr/contact', 'https://c.fr']);
  });
});

describe('provenance', () => {
  const content = [
    {
      type: 'server_tool_use',
      id: 's1',
      name: 'web_search',
      input: { query: 'band practice room Lyon' },
    },
    {
      type: 'web_search_tool_result',
      tool_use_id: 's1',
      caller: { type: 'direct' },
      content: [
        {
          type: 'web_search_result',
          url: 'https://www.annuaire.fr/lyon',
          title: 'A',
          encrypted_content: 'x',
          page_age: null,
        },
        {
          type: 'web_search_result',
          url: 'https://studio-b.fr/',
          title: 'B',
          encrypted_content: 'x',
          page_age: null,
        },
      ],
    },
    {
      type: 'server_tool_use',
      id: 's2',
      name: 'web_search',
      input: { query: 'practice space Villeurbanne' },
    },
    {
      type: 'web_search_tool_result',
      tool_use_id: 's2',
      caller: { type: 'direct' },
      content: [
        {
          type: 'web_search_result',
          url: 'https://c.fr/tarifs',
          title: 'C',
          encrypted_content: 'x',
          page_age: null,
        },
      ],
    },
    { type: 'server_tool_use', id: 's3', name: 'web_search', input: {} },
    { type: 'server_tool_use', id: 'f1', name: 'web_fetch', input: { url: 'https://d.fr' } },
    {
      type: 'web_fetch_tool_result',
      tool_use_id: 'f1',
      caller: { type: 'direct' },
      content: { type: 'web_fetch_result', url: 'https://d.fr/', retrieved_at: null, content: {} },
    },
    {
      type: 'web_fetch_tool_result',
      tool_use_id: 'f2',
      caller: { type: 'direct' },
      content: { type: 'web_fetch_tool_error', error_code: 'url_not_accessible' },
    },
    {
      type: 'web_fetch_tool_result',
      tool_use_id: 'f3',
      caller: { type: 'direct' },
      content: { type: 'web_fetch_result', url: 'https://d.fr/', retrieved_at: null, content: {} },
    },
  ] as unknown as Anthropic.ContentBlock[];

  it('picks up the queries run and their results, in order, without empty queries', () => {
    expect(collectSearchQueries(content)).toEqual([
      {
        query: 'band practice room Lyon',
        urls: ['https://www.annuaire.fr/lyon', 'https://studio-b.fr/'],
      },
      { query: 'practice space Villeurbanne', urls: ['https://c.fr/tarifs'] },
    ]);
  });

  it('picks up the pages read in full, without errors or duplicates', () => {
    expect(collectFetchedUrls(content)).toEqual(['https://d.fr/']);
  });
});

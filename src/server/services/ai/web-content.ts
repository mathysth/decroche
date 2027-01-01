/**
 * What Claude actually saw during a web search: pages, queries and their results. Pure, tested in web-content.spec.ts.
 */
import type Anthropic from '@anthropic-ai/sdk';

/** URLs seen in a response: search results, pages read and citations */
export function collectUrls(content: readonly Anthropic.ContentBlock[]): string[] {
  const urls: string[] = [];
  for (const block of content) {
    if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) {
      for (const result of block.content) urls.push(result.url);
    } else if (
      block.type === 'web_fetch_tool_result' &&
      block.content.type === 'web_fetch_result'
    ) {
      urls.push(block.content.url);
    } else if (block.type === 'text' && block.citations) {
      for (const citation of block.citations) {
        if (citation.type === 'web_search_result_location') urls.push(citation.url);
      }
    }
  }
  return urls;
}

/** A web search query run by Claude and the URLs it returned */
export interface SearchQueryResult {
  query: string;
  urls: string[];
}

/**
 * Web search queries actually run (“web_search” server_tool_use blocks) with their results (web_search_tool_result
 * blocks, linked by tool_use_id), in order. Used to say which query found a candidate.
 */
export function collectSearchQueries(
  content: readonly Anthropic.ContentBlock[],
): SearchQueryResult[] {
  const byId = new Map<string, SearchQueryResult>();
  const ordered: SearchQueryResult[] = [];
  for (const block of content) {
    if (block.type === 'server_tool_use' && block.name === 'web_search') {
      const input = block.input as { query?: unknown } | null;
      const query = typeof input?.query === 'string' ? input.query.trim() : '';
      if (!query) continue;
      const entry = { query, urls: [] };
      byId.set(block.id, entry);
      ordered.push(entry);
    } else if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) {
      const entry = byId.get(block.tool_use_id);
      if (entry) for (const result of block.content) entry.urls.push(result.url);
    }
  }
  return ordered;
}

/** Pages read in full (successful web_fetch results), deduplicated */
export function collectFetchedUrls(content: readonly Anthropic.ContentBlock[]): string[] {
  const urls: string[] = [];
  for (const block of content) {
    if (block.type === 'web_fetch_tool_result' && block.content.type === 'web_fetch_result') {
      urls.push(block.content.url);
    }
  }
  return [...new Set(urls)];
}

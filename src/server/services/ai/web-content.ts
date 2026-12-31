/** Ce que Claude a vraiment vu pendant une recherche web : pages, requêtes et leurs résultats. Pur, testé dans web-content.spec.ts. */
import type Anthropic from '@anthropic-ai/sdk';

/** URL vues dans une réponse : résultats de recherche, pages lues et citations */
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

/** Une requête de recherche web lancée par Claude et les URL qu'elle a renvoyées */
export interface SearchQueryResult {
  query: string;
  urls: string[];
}

/**
 * Requêtes de recherche web réellement lancées (blocs server_tool_use « web_search ») avec leurs résultats (blocs
 * web_search_tool_result, reliés par tool_use_id), dans l'ordre. Sert à dire par quelle requête un candidat a été trouvé.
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

/** Pages lues en entier (résultats web_fetch réussis), dédoublonnées */
export function collectFetchedUrls(content: readonly Anthropic.ContentBlock[]): string[] {
  const urls: string[] = [];
  for (const block of content) {
    if (block.type === 'web_fetch_tool_result' && block.content.type === 'web_fetch_result') {
      urls.push(block.content.url);
    }
  }
  return [...new Set(urls)];
}

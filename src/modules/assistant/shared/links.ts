/** Ce que l'assistant attend de « Trouver », décrit pareil des deux côtés. Sans lui, il ne propose pas de recherche. */
declare global {
  interface DecrocheUiServices {
    'find.ask_url': (request: string, count: number) => string;
  }
}
export {};

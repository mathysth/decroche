/** What the assistant expects from “Find”, described the same on both sides. Without it, it proposes no search. */
declare global {
  interface DecrocheUiServices {
    'find.ask_url': (request: string, count: number) => string;
  }
}
export {};

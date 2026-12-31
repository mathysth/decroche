/** Ce que « Concurrents » attend de « Trouver », décrit pareil des deux côtés. Sans lui, ce module marche aussi. */
declare global {
  interface DecrocheEvents {
    'find.accepted': { itemId: number };
  }
  interface DecrocheServices {
    'find.assert_items': (itemIds: readonly number[]) => void;
  }
}
export {};

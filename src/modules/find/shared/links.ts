/** Ce que « Trouver » donne aux autres modules */
declare global {
  interface DecrocheEvents {
    /** Une fiche trouvée vient d'être gardée ; `leadId` est le client qu'elle est devenue */
    'find.accepted': { itemId: number };
    /** Une recherche a fini, ou s'est arrêtée */
    'find.finished': { searchId: number };
  }
  interface DecrocheServices {
    /** Lève NotFoundError si le compte en cours n'a pas accès à ces fiches trouvées */
    'find.assert_items': (itemIds: readonly number[]) => void;
  }
  interface DecrocheUiServices {
    /** Adresse d'une nouvelle recherche, demande déjà écrite */
    'find.ask_url': (request: string, count: number) => string;
  }
  interface DecrocheHooks {
    /** Lignes ajoutées aux notes d'une fiche au moment où elle devient un client */
    'find.notes': { value: string[]; context: { itemId: number } };
  }
}

/**
 * Emplacement `find.candidate_prep` : sur une fiche trouvée, dans « Préparer l'appel ». Le composant reçoit `id` (la fiche),
 * `leadId` (le client qu'elle est devenue, ou null) et `disabled` ; il émet `filled` si quelque chose y est déjà noté.
 */
export const CANDIDATE_PREP = 'find.candidate_prep';

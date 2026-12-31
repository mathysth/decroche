/** La demande d'une recherche, avant son plan */
export const MIN_PROMPT = 5;
export const MAX_PROMPT = 2000;

/** La demande remise au propre par l'IA, et les détails qui la rendraient plus précise */
export interface ImprovedRequest {
  prompt: string;
  missing: string[];
}

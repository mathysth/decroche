/** A search request, before its plan */
export const MIN_PROMPT = 5;
export const MAX_PROMPT = 2000;

/** The request as tidied up by the AI, and the details that would make it more precise */
export interface ImprovedRequest {
  prompt: string;
  missing: string[];
}

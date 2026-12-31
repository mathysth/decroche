/** Erreurs attendues, dites à l'utilisateur telles quelles ; leur statut HTTP est dans routes/http.ts */

/** L'action n'a plus de sens dans l'état actuel (déjà fait, en cours, repris…) */
export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

/** Action impossible pour l'instant (recherche en cours, plan vide, nom déjà pris…) → 409 */
export class StateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StateError';
  }
}

export { AppError } from '../../shared/errors.js';

/** Client, recherche, note… qui n'existe pas, ou que ce compte n'a pas le droit de voir */
export class NotFoundError extends Error {
  constructor(message = 'Client introuvable') {
    super(message);
    this.name = 'NotFoundError';
  }
}

/** Expected errors, told to the user as is; their HTTP status is in routes/http.ts */

/** The action no longer makes sense in the current state (already done, in progress, taken over…) */
export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

/** Action impossible for now (search in progress, empty plan, name already taken…) → 409 */
export class StateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StateError';
  }
}

export { AppError } from '../../shared/errors.js';

/** Client, search, note… that does not exist, or that this account is not allowed to see */
export class NotFoundError extends Error {
  constructor(message = 'Client introuvable') {
    super(message);
    this.name = 'NotFoundError';
  }
}

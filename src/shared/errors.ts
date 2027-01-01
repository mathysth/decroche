/**
 * Error whose HTTP status is chosen by whoever throws it: a module doesn't have to register in the core's list. Its
 * message is shown as is to the user.
 */
export class AppError extends Error {
  constructor(
    message: string,
    /** 422: a module calls the core the wrong way, its code has to change */
    readonly status: 400 | 403 | 404 | 409 | 422 | 502 = 400,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

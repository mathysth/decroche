/**
 * Erreur dont le statut HTTP est choisi par celui qui la lève : un module n'a pas à s'inscrire dans la liste du noyau.
 * Son message s'affiche tel quel à l'utilisateur.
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

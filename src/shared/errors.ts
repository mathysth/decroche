/**
 * Erreur dont le statut HTTP est choisi par celui qui la lève : un module n'a pas à s'inscrire dans la liste du noyau.
 * Son message s'affiche tel quel à l'utilisateur.
 */
export class AppError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 403 | 404 | 409 | 502 = 400,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

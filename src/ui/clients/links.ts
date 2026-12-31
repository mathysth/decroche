/** Les liens d'un e-mail, écrits en toutes lettres pendant qu'on le rédige : le vrai lien est posé à l'envoi */
import { emailTokens } from '../modules/registry';

export const toWords = (body: string): string =>
  emailTokens.value.reduce((text, { token, words }) => text.replaceAll(token, words), body);
export const fromWords = (body: string): string =>
  emailTokens.value.reduce((text, { token, words }) => text.replaceAll(words, token), body);

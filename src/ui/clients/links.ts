/** An e-mail's links, written out in words while drafting: the real link is inserted at sending */
import { emailTokens } from '../modules/registry';

export const toWords = (body: string): string =>
  emailTokens.value.reduce((text, { token, words }) => text.replaceAll(token, words), body);
export const fromWords = (body: string): string =>
  emailTokens.value.reduce((text, { token, words }) => text.replaceAll(words, token), body);

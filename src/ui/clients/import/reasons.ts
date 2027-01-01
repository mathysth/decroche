/** Why a line wasn't added, or a venue isn't to be sorted: the server's words, said the way people talk */
import { tr } from '../../../shared/i18n';
import { displayPhone } from '../../format';

/** The server's words for what it recognized or blocked */
const WORDS: Record<string, string> = {
  website: tr('website'),
  domain: tr('website'),
  email: tr('email'),
  phone: tr('phone'),
  'phone number': tr('phone'),
};
const identifier = (kind: string, value: string): string =>
  `${WORDS[kind]} ${kind.startsWith('phone') ? displayPhone(value) : value}`;

/** “domain alma.fr (said no)” → “website alma.fr (said no)”; several rules follow one another, separated by a comma */
export const blockedBy = (rules: string): string =>
  rules.replace(/(?<=^|, )(domain|email|phone) (\S+)/g, (_, kind: string, value: string) =>
    identifier(kind, value),
  );

/** “same website (alma.fr), client no. 12” → “website alma.fr”: the link already leads to the client */
export const recognisedBy = (reason: string): string =>
  reason.replace(
    /^same (website|email|phone number) \((.*)\)(?:, client no\. \d+)?$/,
    (_, kind: string, value: string) => identifier(kind, value),
  );

/** Why a line wasn't added, or a venue isn't to be sorted: the server's words, said the way people talk */
import { tr } from '../../../shared/i18n';
import { displayPhone } from '../../format';

/** The server's words for what it recognized or blocked */
const WORDS: Record<string, string> = {
  site: tr('site'),
  domaine: tr('site'),
  'e-mail': tr('e-mail'),
  téléphone: tr('téléphone'),
};
const identifier = (kind: string, value: string): string =>
  `${WORDS[kind]} ${kind === 'téléphone' ? displayPhone(value) : value}`;

/** “domaine alma.fr (a dit non)” → “site alma.fr (said no)”; several rules follow one another, separated by a comma */
export const blockedBy = (rules: string): string =>
  rules.replace(/(?<=^|, )(domaine|e-mail|téléphone) (\S+)/g, (_, kind: string, value: string) =>
    identifier(kind, value),
  );

/** “même site (alma.fr), prospect n° 12” → “site alma.fr”: the link already leads to the client */
export const recognisedBy = (reason: string): string =>
  reason.replace(
    /^même (site|e-mail|téléphone) \((.*)\)(?:, prospect n° \d+)?$/,
    (_, kind: string, value: string) => identifier(kind, value),
  );

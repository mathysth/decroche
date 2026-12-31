/** Pourquoi une ligne n'a pas été ajoutée, ou un lieu n'est pas à trier : les mots du serveur, dits comme on parle */
import { tr } from '../../../shared/i18n';
import { displayPhone } from '../../format';

/** Les mots du serveur pour ce qu'il a reconnu ou bloqué */
const WORDS: Record<string, string> = {
  site: tr('site'),
  domaine: tr('site'),
  'e-mail': tr('e-mail'),
  téléphone: tr('téléphone'),
};
const identifier = (kind: string, value: string): string =>
  `${WORDS[kind]} ${kind === 'téléphone' ? displayPhone(value) : value}`;

/** « domaine alma.fr (a dit non) » → « site alma.fr (a dit non) » ; plusieurs règles se suivent, séparées par une virgule */
export const blockedBy = (rules: string): string =>
  rules.replace(/(?<=^|, )(domaine|e-mail|téléphone) (\S+)/g, (_, kind: string, value: string) =>
    identifier(kind, value),
  );

/** « même site (alma.fr), prospect n° 12 » → « site alma.fr » : le lien mène déjà au client */
export const recognisedBy = (reason: string): string =>
  reason.replace(
    /^même (site|e-mail|téléphone) \((.*)\)(?:, prospect n° \d+)?$/,
    (_, kind: string, value: string) => identifier(kind, value),
  );

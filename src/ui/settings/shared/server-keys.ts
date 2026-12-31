/** Une clé ne se tape ni ne se lit dans l'application : on dit seulement où la ranger */
import { tr } from '../../../shared/i18n';

export const WHERE_KEYS_GO = tr(
  'À coller dans les variables du serveur, ou dans {file} sur ton ordinateur. Redémarre ensuite l’application.',
  { file: '~/.decroche/.env' },
);

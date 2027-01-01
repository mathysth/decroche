/** A key is neither typed nor read in the app: we only say where to put it */
import { tr } from '../../../shared/i18n';

export const WHERE_KEYS_GO = tr(
  'À coller dans les variables du serveur, ou dans {file} sur ton ordinateur. Redémarre ensuite l’application.',
  { file: '~/.decroche/.env' },
);

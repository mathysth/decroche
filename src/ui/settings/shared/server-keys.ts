/** A key is neither typed nor read in the app: we only say where to put it */
import { tr } from '../../../shared/i18n';

export const WHERE_KEYS_GO = tr(
  'Paste it into the server’s environment, or into {file} on your computer. Then restart the app.',
  { file: '~/.decroche/.env' },
);

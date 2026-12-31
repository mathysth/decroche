/**
 * Interface en anglais : le texte français du code est la clé, rangé par partie de l'application. Une clé n'est
 * écrite qu'une fois ; si deux parties s'en servent, elle va dans shared. `pnpm i18n:check` signale les écarts.
 */
import { board } from './en/board';
import { brand } from './en/brand';
import { clients } from './en/clients';
import { kit } from './en/kit';
import { find } from './en/find';
import { menu } from './en/menu';
import { record } from './en/record';
import { sales } from './en/sales';
import { settings } from './en/settings';
import { shared } from './en/shared';
import { shell } from './en/shell';

export const en: Record<string, string> = {
  ...shared,
  ...menu,
  ...shell,
  ...clients,
  ...record,
  ...board,
  ...kit,
  ...find,
  ...sales,
  ...settings,
  ...brand,
};

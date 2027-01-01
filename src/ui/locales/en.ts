/**
 * Interface in English: the French text in the code is the key, arranged by part of the application. A key is written
 * only once; if two parts use it, it goes in shared. `pnpm i18n:check` reports discrepancies.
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

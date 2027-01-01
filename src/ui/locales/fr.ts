/**
 * Interface in French: the English text in the code is the key, arranged by part of the application. A key is written
 * only once; if two parts use it, it goes in shared. `pnpm i18n:check` reports discrepancies.
 */
import { board } from './fr/board';
import { brand } from './fr/brand';
import { clients } from './fr/clients';
import { kit } from './fr/kit';
import { find } from './fr/find';
import { menu } from './fr/menu';
import { record } from './fr/record';
import { sales } from './fr/sales';
import { settings } from './fr/settings';
import { shared } from './fr/shared';
import { shell } from './fr/shell';

export const fr: Record<string, string> = {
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

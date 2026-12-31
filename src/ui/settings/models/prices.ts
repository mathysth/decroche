/** Prix d'un modèle, toujours en dollars comme chez les fournisseurs : « 0,125 $ » */
import { formatter } from '../../../shared/base';

import type { ModelCatalogEntry } from '../../../shared/types';
import { currentLocale, tr } from '../../../shared/i18n';

export const dollars = (value: number): string =>
  formatter(currentLocale()).number(value, {
    style: 'currency',
    currency: 'USD',
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  });

export const priceHint = ({ inputUsd, outputUsd }: ModelCatalogEntry): string =>
  tr('{input} lu, {output} écrit', { input: dollars(inputUsd), output: dollars(outputUsd) });

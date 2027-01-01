/**
 * For specs only: gives the core a real trade (“Studios and venues”) without the module registry or a database. Import
 * it for its side effect: `import '../testing/trade.js';` Specs that also turn modules on pass `TRADE` to
 * `setEnabledModules`.
 */
import card from '../../modules/places/module.json' with { type: 'json' };
import { tradeManifest, type AppTrade } from '../modules/builder/shared/app.js';
import { provideTrade, type Trade } from '../shared/trade.js';

export const PLACES = tradeManifest(card.trade as AppTrade);
export const TRADE: Trade = {
  kinds: PLACES.leadKinds ?? [],
  columns: PLACES.search?.columns ?? [],
  examples: PLACES.search?.examples ?? [],
  fit: PLACES.search?.fit ?? null,
  recordFields: [],
};
provideTrade(() => TRADE);

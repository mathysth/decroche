/**
 * For specs only: gives the core a real trade (« Studios et lieux ») without the module registry or a database.
 * Import it for its side effect: `import '../testing/trade.js';`
 * Specs that also turn modules on pass `TRADE` to `setEnabledModules`.
 */
import { manifest } from '../modules/places/shared/manifest.js';
import { provideTrade, type Trade } from '../shared/trade.js';

export const TRADE: Trade = {
  kinds: manifest.leadKinds ?? [],
  columns: manifest.search?.columns ?? [],
  examples: manifest.search?.examples ?? [],
  fit: manifest.search?.fit ?? null,
  recordFields: [],
};
provideTrade(() => TRADE);

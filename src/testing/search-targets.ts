/** For server specs only: the trade, plus where the open databases keep those places. Import it for its side effect. */
import './trade.js';
import { search } from '../modules/places/server/search.js';
import { provideSearchTargets } from '../server/services/search-targets.js';

provideSearchTargets(() => ({
  targets: search?.targets ?? [],
  reject: (candidate) => search?.reject?.(candidate) ?? null,
  legacyTags: (search?.legacyTags ?? {}) as Record<string, string[]>,
}));

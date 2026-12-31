/** For server specs only: the trade, plus where the open databases keep those places. Import it for its side effect. */
import { PLACES } from './trade.js';
import { provideSearchTargets } from '../server/services/search-targets.js';

provideSearchTargets(() => ({
  targets: PLACES.search?.targets ?? [],
  exclude: PLACES.search?.exclude ?? [],
}));

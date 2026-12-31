/** For server specs only: business types as an administrator writes them, without a database. No argument: none left. */
import { provideSearchTargets } from '../server/services/search-targets.js';
import type { PlaceKindInfo } from '../shared/types.js';
import { type LeadKind, NO_TRADE, provideTrade } from '../shared/trade.js';

export function giveOwnKinds(...own: { kind: LeadKind; target: PlaceKindInfo }[]): void {
  provideTrade(() => ({ ...NO_TRADE, kinds: own.map(({ kind }) => kind) }));
  provideSearchTargets(() => ({
    targets: own.map(({ target }) => target),
    reject: () => null,
    legacyTags: {},
  }));
}

/** A place rejected during a search, and why */
import { quoted, tr } from '../../../../../sdk/ui';
import type { RejectFeedback } from '../../../shared/types';
import { rejectLabel } from '../../triage/reject-reason';

/** Its record in Find, where it can be put back up for sorting; nothing if the search has been deleted */
export const placeLink = ({ searchId, itemId }: RejectFeedback): string | null =>
  searchId !== null && itemId !== null ? `/find/${searchId}?item=${itemId}` : null;

/** “Too big or a chain, “an 800-seat barge”” */
export const whyRejected = ({ code, note }: RejectFeedback): string =>
  [note && !code ? '' : rejectLabel(code), note && quoted(note)].filter(Boolean).join(', ');

/** What the AI made of this reason; nothing when there is no reason to read */
export function whatBecame({ withdrawnAt, code, processedAt }: RejectFeedback): string {
  if (withdrawnAt) return tr('Back to sort');
  if (!code) return '';
  return processedAt ? tr('Already read') : tr('To read');
}

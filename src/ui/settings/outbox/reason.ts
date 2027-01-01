/**
 * Why a scheduled e-mail will no longer go out. The database keeps the old sentence (“le prospect a répondu”), we
 * reword it.
 */
import type { StopReason } from '../../../shared/outbox';
import { tr, trServer } from '../../../shared/i18n';
import { stopReasonOf } from '../../stop-reason';

const WORDS: Record<StopReason, string> = {
  replied: tr('the client replied'),
  unsubscribed: tr('the client replied “stop”'),
  bounced: tr('the client’s address doesn’t exist'),
  do_not_contact: tr('the client doesn’t want to be contacted any more'),
  lead_closed: tr('you’re no longer reaching out to this client'),
  manual: tr('someone stopped the emails'),
  failed: tr('an email couldn’t be sent'),
  mailbox_removed: tr('the sending mailbox was deleted'),
};

export function stopReason(stored: string | null): string | null {
  const reason = stopReasonOf(stored);
  return reason ? WORDS[reason] : trServer(stored);
}

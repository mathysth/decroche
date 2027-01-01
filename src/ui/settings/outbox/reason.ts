/**
 * Why a scheduled e-mail will no longer go out. The database keeps the old sentence (“le prospect a répondu”), we
 * reword it.
 */
import type { StopReason } from '../../../shared/outbox';
import { tr, trServer } from '../../../shared/i18n';
import { stopReasonOf } from '../../stop-reason';

const WORDS: Record<StopReason, string> = {
  replied: tr('le client a répondu'),
  unsubscribed: tr('le client a répondu « stop »'),
  bounced: tr('l’adresse du client n’existe pas'),
  do_not_contact: tr('le client ne veut plus être contacté'),
  lead_closed: tr('le client n’est plus à démarcher'),
  manual: tr('quelqu’un a arrêté les envois'),
  failed: tr('un envoi a échoué'),
  mailbox_removed: tr('la boîte d’envoi a été supprimée'),
};

export function stopReason(stored: string | null): string | null {
  const reason = stopReasonOf(stored);
  return reason ? WORDS[reason] : trServer(stored);
}

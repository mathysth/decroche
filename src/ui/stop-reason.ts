/** Why a client's e-mails stopped: the database keeps the sentence, we recover the reason */
import { trServer } from '../shared/i18n';
import { STOP_REASON_LABELS, STOP_REASONS, type StopReason } from '../shared/outbox';

const plain = (text: string) => text.replace(/\u00a0/g, ' ');

export function stopReasonOf(stored: string | null | undefined): StopReason | undefined {
  const text = plain(trServer(stored) ?? '');
  return STOP_REASONS.find((reason) => plain(STOP_REASON_LABELS[reason]) === text);
}

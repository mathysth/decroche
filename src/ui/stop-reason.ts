/** Pourquoi les e-mails d'un client se sont arrêtés : la base garde la phrase, on retrouve la raison */
import { trServer } from '../shared/i18n';
import { STOP_REASON_LABELS, STOP_REASONS, type StopReason } from '../shared/outbox';

const plain = (text: string) => text.replace(/\u00a0/g, ' ');

export function stopReasonOf(stored: string | null | undefined): StopReason | undefined {
  const text = plain(trServer(stored) ?? '');
  return STOP_REASONS.find((reason) => plain(STOP_REASON_LABELS[reason]) === text);
}

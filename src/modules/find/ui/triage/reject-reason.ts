/** Why a place is rejected: the reasons and their labels, the same in sorting and in what the AI has learned */
import { tr } from '../../../../sdk/ui';
import { REJECT_REASONS, type RejectReasonCode } from '../../shared/types';

export { REJECT_REASONS };

const LABELS = Object.fromEntries(
  REJECT_REASONS.map((reason) => [reason.code, reason.label]),
) as Record<RejectReasonCode, string>;

/** Short label of a reason (code null: rejected without a reason) */
export function rejectLabel(code: RejectReasonCode | null): string {
  return code ? LABELS[code] : tr('Sans raison');
}

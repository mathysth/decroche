/** Pourquoi on écarte un lieu : les raisons et leur libellé, les mêmes au tri et dans ce que l'IA a appris */
import { tr } from '../../../../sdk/ui';
import { REJECT_REASONS, type RejectReasonCode } from '../../shared/types';

export { REJECT_REASONS };

const LABELS = Object.fromEntries(
  REJECT_REASONS.map((reason) => [reason.code, reason.label]),
) as Record<RejectReasonCode, string>;

/** Libellé court d'une raison (code null : écarté sans raison) */
export function rejectLabel(code: RejectReasonCode | null): string {
  return code ? LABELS[code] : tr('Sans raison');
}

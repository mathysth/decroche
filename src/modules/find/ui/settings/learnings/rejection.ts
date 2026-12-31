/** Un lieu écarté pendant une recherche, et pourquoi */
import { quoted, tr } from '../../../../../sdk/ui';
import type { RejectFeedback } from '../../../shared/types';
import { rejectLabel } from '../../triage/reject-reason';

/** Sa fiche dans Trouver, où on peut le remettre à trier ; rien si la recherche a été supprimée */
export const placeLink = ({ searchId, itemId }: RejectFeedback): string | null =>
  searchId !== null && itemId !== null ? `/find/${searchId}?item=${itemId}` : null;

/** « Trop grand ou chaîne, « une péniche de 800 places » » */
export const whyRejected = ({ code, note }: RejectFeedback): string =>
  [note && !code ? '' : rejectLabel(code), note && quoted(note)].filter(Boolean).join(', ');

/** Ce que l'IA a fait de cette raison ; rien quand il n'y a pas de raison à lire */
export function whatBecame({ withdrawnAt, code, processedAt }: RejectFeedback): string {
  if (withdrawnAt) return tr('Remis à trier');
  if (!code) return '';
  return processedAt ? tr('Déjà lu') : tr('À lire');
}

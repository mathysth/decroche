/** Ce qui vient ensuite avec un client, dit pareil sur sa carte et dans le tableau */
import { tr, withColon } from '../../../shared/i18n';
import type { Todo } from '../../stages';
import { callState } from '../call';
import { isLate, shortWhen } from '../words';

/** « Demain : rappeler » : quand, en Brique si c'est passé, puis quoi */
export function dated(text: string, todo?: Todo): { when: string; late: boolean; text: string } {
  const when = todo ? shortWhen(todo) : '';
  if (!when) return { when, late: false, text };
  return {
    when: withColon(when),
    late: isLate(todo!),
    text: text.charAt(0).toLowerCase() + text.slice(1),
  };
}

/** Un appel est ouvert avec lui : le noter passe avant tout le reste. Vide : aucun. */
export function callText(id: number): string {
  const state = callState(id);
  if (!state) return '';
  return state === 'live' ? tr('En ligne') : tr('Appel à noter');
}

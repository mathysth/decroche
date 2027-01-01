/** What comes next with a client, said the same way on their card and in the table */
import { tr, withColon } from '../../../shared/i18n';
import type { Todo } from '../../stages';
import { callState } from '../call';
import { isLate, shortWhen } from '../words';

/** “Tomorrow: call back”: when, in Brique if past, then what */
export function dated(text: string, todo?: Todo): { when: string; late: boolean; text: string } {
  const when = todo ? shortWhen(todo) : '';
  if (!when) return { when, late: false, text };
  return {
    when: withColon(when),
    late: isLate(todo!),
    text: text.charAt(0).toLowerCase() + text.slice(1),
  };
}

/** A call is open with them: logging it comes before everything else. Empty: none. */
export function callText(id: number): string {
  const state = callState(id);
  if (!state) return '';
  return state === 'live' ? tr('On the line') : tr('Call to log');
}

/** Remove a line from what is being corrected: the message puts it back, and the keyboard stays in the same place */
import { nextTick } from 'vue';

import { tr } from '../../../shared/i18n';
import { toast } from '../../feedback';

/** `list`: the current list, not the previous one. A rereading of their record may have replaced it in the meantime. */
export function removeWithUndo<T>(list: () => T[], index: number, message: string): void {
  const [gone] = list().splice(index, 1);
  toast(message, 'ok', undefined, {
    label: tr('Annuler'),
    run: () => {
      if (gone !== undefined) list().splice(index, 0, gone);
    },
  });
}

/** The button left with its line: focus goes to the next one's, otherwise to the last */
export async function focusAt(
  root: HTMLElement | null,
  selector: string,
  index: number,
): Promise<void> {
  await nextTick();
  const elements = [...(root?.querySelectorAll<HTMLElement>(selector) ?? [])];
  (elements[index] ?? elements.at(-1))?.focus({ preventScroll: true });
}

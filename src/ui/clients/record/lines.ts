/** Retirer une ligne de ce qu'on corrige : le message la remet, et le clavier reste au même endroit */
import { nextTick } from 'vue';

import { tr } from '../../../shared/i18n';
import { toast } from '../../feedback';

/** `list` : la liste du moment, pas celle d'avant. Une relecture de sa fiche a pu la remplacer entre-temps. */
export function removeWithUndo<T>(list: () => T[], index: number, message: string): void {
  const [gone] = list().splice(index, 1);
  toast(message, 'ok', undefined, {
    label: tr('Annuler'),
    run: () => {
      if (gone !== undefined) list().splice(index, 0, gone);
    },
  });
}

/** Le bouton est parti avec sa ligne : le focus va à celui de la suivante, sinon au dernier */
export async function focusAt(
  root: HTMLElement | null,
  selector: string,
  index: number,
): Promise<void> {
  await nextTick();
  const elements = [...(root?.querySelectorAll<HTMLElement>(selector) ?? [])];
  (elements[index] ?? elements.at(-1))?.focus({ preventScroll: true });
}

/**
 * Dialog laid over the page: ConfirmDialog, FormDialog, ⌘K. The last one opened is in front, because its Teleport is
 * appended to the end of <body> when it opens. What is behind becomes inert (no click, no keyboard, no reading), Escape
 * closes only this one, and focus returns to the button that opened it.
 *
 * The root (`.scrim`) is a direct child of <body>. Its box carries `aria-modal` and `tabindex="-1"`.
 */
import { onBeforeUnmount, onMounted, type Ref } from 'vue';

/** Open dialogs, the front one last */
const stack: HTMLElement[] = [];

const boxOf = (root: HTMLElement | undefined) => root?.querySelector<HTMLElement>('[aria-modal]');

/** Messages (ToastHost) stay readable and clickable on top of a dialog */
function muteBehind(): void {
  const front = stack.at(-1);
  let behind = !!front;
  for (const element of document.body.children) {
    if (element === front) behind = false;
    element.toggleAttribute('inert', behind && !element.classList.contains('toasts'));
  }
}

export function useModal(
  root: Ref<HTMLElement | null>,
  { close, first }: { close: () => void; first?: () => HTMLElement | null | undefined },
): void {
  const opener = document.activeElement as HTMLElement | null;
  let mine: HTMLElement;

  function onKey(event: KeyboardEvent): void {
    // A button that gets disabled or a line that gets removed loses focus: the key then lands on <body>
    const lost = event.target === document.body && stack.at(-1) === mine;
    if (event.currentTarget === window && !lost) return;
    // Page shortcuts go quiet. ⌘K gets through: App.vue listens for it.
    if (!event.metaKey && !event.ctrlKey) event.stopPropagation();
    if (event.key === 'Escape' && !event.isComposing) close();
  }

  onMounted(() => {
    mine = root.value!;
    stack.push(mine);
    // A module has put its dialog in front of everything (ModuleFrame): this one goes in front of that
    if (document.querySelector(':popover-open')) {
      mine.popover = 'manual';
      mine.showPopover();
    }
    muteBehind();
    mine.addEventListener('keydown', onKey);
    // In capture: before the page shortcuts, also set on window
    window.addEventListener('keydown', onKey, true);
    first?.()?.focus();
    if (!mine.contains(document.activeElement)) boxOf(mine)?.focus();
  });

  // Before unmounting: a dialog opened right after thus finds the right button again
  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKey, true);
    stack.splice(stack.indexOf(mine), 1);
    muteBehind();
    opener?.focus({ preventScroll: true });
    // The button may have disappeared or been disabled in the meantime
    if (mine.contains(document.activeElement)) boxOf(stack.at(-1))?.focus({ preventScroll: true });
  });
}

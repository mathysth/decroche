/**
 * Fenêtre posée au-dessus de la page : ConfirmDialog, FormDialog, ⌘K. La dernière ouverte est devant, parce que
 * son Teleport s'ajoute à la fin de <body> au moment où elle s'ouvre. Ce qui est derrière devient inerte (ni clic, ni
 * clavier, ni lecture), Échap ne ferme qu'elle, et le focus revient au bouton qui l'a ouverte.
 *
 * La racine (`.scrim`) est un enfant direct de <body>. Sa boîte porte `aria-modal` et `tabindex="-1"`.
 */
import { onBeforeUnmount, onMounted, type Ref } from 'vue';

/** Fenêtres ouvertes, celle de devant en dernier */
const stack: HTMLElement[] = [];

const boxOf = (root: HTMLElement | undefined) => root?.querySelector<HTMLElement>('[aria-modal]');

/** Les messages (ToastHost) restent lus et cliquables par-dessus une fenêtre */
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
    // Un bouton qui se désactive ou une ligne qu'on retire perd le focus : la touche arrive alors sur <body>
    const lost = event.target === document.body && stack.at(-1) === mine;
    if (event.currentTarget === window && !lost) return;
    // Les raccourcis de la page se taisent. ⌘K passe : c'est App.vue qui l'écoute.
    if (!event.metaKey && !event.ctrlKey) event.stopPropagation();
    if (event.key === 'Escape' && !event.isComposing) close();
  }

  onMounted(() => {
    mine = root.value!;
    stack.push(mine);
    // Un module a mis sa fenêtre devant tout (ModuleFrame) : celle-ci passe encore devant
    if (document.querySelector(':popover-open')) {
      mine.popover = 'manual';
      mine.showPopover();
    }
    muteBehind();
    mine.addEventListener('keydown', onKey);
    // En capture : avant les raccourcis de la page, eux aussi posés sur window
    window.addEventListener('keydown', onKey, true);
    first?.()?.focus();
    if (!mine.contains(document.activeElement)) boxOf(mine)?.focus();
  });

  // Avant le démontage : une fenêtre ouverte dans la foulée retrouve ainsi le bon bouton
  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKey, true);
    stack.splice(stack.indexOf(mine), 1);
    muteBehind();
    opener?.focus({ preventScroll: true });
    // Le bouton a pu disparaître ou se désactiver entre-temps
    if (mine.contains(document.activeElement)) boxOf(stack.at(-1))?.focus({ preventScroll: true });
  });
}

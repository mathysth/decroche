/**
 * Ouverture d'une liste flottante (Select, Menu, filtres) sous son bouton. La liste est rendue dans <body>
 * (Teleport) en position fixe : un tableau ou une carte qui coupe ce qui dépasse ne la coupe plus. Elle se replace au
 * défilement et au redimensionnement, se retourne au-dessus du bouton quand la place manque en bas, et se ferme au clic
 * dehors ou avec Échap (le focus revient au bouton).
 */
import { nextTick, onBeforeUnmount, ref, type Ref } from 'vue';

import { PHONE_QUERY } from '../../viewport';

/** Écart gardé avec les bords de l'écran */
const EDGE = 8;
const CONTROLS = 'button, input, textarea, select, label, [contenteditable="true"]';

export interface PopoverOptions {
  /** Largeur minimale : celle du bouton par défaut */
  matchWidth?: boolean;
  align?: 'start' | 'end';
  /** Hauteur maximale de la liste */
  maxHeight?: number;
}

export function usePopover(
  trigger: Ref<HTMLElement | null>,
  panel: Ref<HTMLElement | null>,
  options: PopoverOptions = {},
) {
  const open = ref(false);
  const style = ref<Record<string, string>>({});

  function place(): void {
    const el = trigger.value;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const max = options.maxHeight ?? 320;
    const gap = 6;
    const below = window.innerHeight - rect.bottom - gap - EDGE;
    const above = rect.top - gap - EDGE;
    const flip = below < Math.min(max, 200) && above > below;
    const height = Math.max(120, Math.min(max, flip ? above : below));
    // Le bouton près d'un bord : la liste glisse pour rester entière à l'écran
    const room = Math.max(EDGE, window.innerWidth - (panel.value?.offsetWidth ?? 0) - EDGE);
    const next: Record<string, string> = {
      position: 'fixed',
      maxHeight: `${height}px`,
      minWidth: `${options.matchWidth === false ? 0 : rect.width}px`,
    };
    if (flip) next.bottom = `${window.innerHeight - rect.top + gap}px`;
    else next.top = `${rect.bottom + gap}px`;
    if (options.align === 'end')
      next.right = `${Math.min(room, Math.max(EDGE, window.innerWidth - rect.right))}px`;
    else next.left = `${Math.min(room, Math.max(EDGE, rect.left))}px`;
    style.value = next;
  }

  function onDocDown(event: Event): void {
    const target = event.target as Element;
    if (trigger.value?.contains(target) || panel.value?.contains(target)) return;
    // Cet appui ferme la liste et rien d'autre : un client de la liste derrière ne s'ouvre pas, la fenêtre qui la porte
    // reste ouverte. À la souris, un bouton ou un champ visé exprès répond tout de suite.
    const alone = window.matchMedia(PHONE_QUERY).matches || !target.closest(CONTROLS);
    hide(alone);
    if (!alone) return;
    event.preventDefault();
    skipClick();
  }

  function listen(on: boolean): void {
    const method = on ? 'addEventListener' : 'removeEventListener';
    // pointerdown : sur iPhone, un appui dans le vide n'envoie pas mousedown
    document[method]('pointerdown', onDocDown, true);
    window[method]('resize', place);
    window[method]('scroll', place, true);
  }

  async function show(): Promise<void> {
    if (open.value) return;
    place();
    open.value = true;
    listen(true);
    await nextTick();
    place();
  }

  function hide(focusTrigger = true): void {
    if (!open.value) return;
    open.value = false;
    listen(false);
    if (!focusTrigger) return;
    const el = trigger.value;
    const target = el?.matches('button, input, [tabindex]')
      ? el
      : el?.querySelector<HTMLElement>('button, [tabindex]');
    target?.focus();
  }

  function toggle(): void {
    if (open.value) hide();
    else void show();
  }

  onBeforeUnmount(() => listen(false));

  return { open, style, show, hide, toggle, place };
}

/** Le clic de l'appui en cours ne compte pas ; un appui sans clic (on fait défiler) rend la main au suivant */
function skipClick(): void {
  const skip = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
    stop();
  };
  const stop = () => {
    window.removeEventListener('click', skip, true);
    window.removeEventListener('pointerdown', stop, true);
  };
  window.addEventListener('click', skip, true);
  window.addEventListener('pointerdown', stop, true);
}

/**
 * Texte sans accents ni majuscules, pour chercher « méni » dans « Ménilmontant ». L'apostrophe du clavier vaut la nôtre, et
 * NFKD rend simples les espaces insécables posées par tr().
 */
export function fold(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replaceAll('’', "'")
    .toLowerCase();
}

let seq = 0;
/** Identifiant unique pour relier un bouton à sa liste (aria-controls) */
export function uid(prefix: string): string {
  seq += 1;
  return `${prefix}-${seq}`;
}

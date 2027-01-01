/**
 * Opening of a floating list (Select, Menu, filters) under its button. The list is rendered in <body> (Teleport) in
 * fixed position: a table or a card that clips overflow no longer clips it. It repositions on scroll and resize, flips
 * above the button when there is no room below, and closes on an outside click or with Escape (focus returns to the
 * button).
 */
import { nextTick, onBeforeUnmount, ref, type Ref } from 'vue';

import { PHONE_QUERY } from '../../viewport';

/** Gap kept from the screen edges */
const EDGE = 8;
const CONTROLS = 'button, input, textarea, select, label, [contenteditable="true"]';

export interface PopoverOptions {
  /** Minimum width: the button's by default */
  matchWidth?: boolean;
  align?: 'start' | 'end';
  /** Maximum height of the list */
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
    // Button near an edge: the list slides to stay entirely on screen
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
    // This press closes the list and nothing else: a client in the list behind doesn't open, the dialog that holds it
    // stays open. With a mouse, a button or field aimed at on purpose responds right away.
    const alone = window.matchMedia(PHONE_QUERY).matches || !target.closest(CONTROLS);
    hide(alone);
    if (!alone) return;
    event.preventDefault();
    skipClick();
  }

  function listen(on: boolean): void {
    const method = on ? 'addEventListener' : 'removeEventListener';
    // pointerdown: on iPhone, a tap on empty space doesn't send mousedown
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

/** The click of the current press doesn't count; a press without a click (scrolling) hands over to the next one */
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
 * Text without accents or capitals, to find “méni” in “Ménilmontant”. The keyboard apostrophe counts as ours, and NFKD
 * turns the non-breaking spaces added by tr() into plain ones.
 */
export function fold(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replaceAll('’', "'")
    .toLowerCase();
}

let seq = 0;
/** Unique identifier to link a button to its list (aria-controls) */
export function uid(prefix: string): string {
  seq += 1;
  return `${prefix}-${seq}`;
}

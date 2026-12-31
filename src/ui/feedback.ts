/** Retours d'action partagés : messages courts (ToastHost) et questions (ConfirmDialog), jamais alert, confirm ni prompt */
import { reactive, ref, watch } from 'vue';

import { tr } from '../shared/i18n';

export type ToastTone = 'ok' | 'danger' | 'info';

/** Ce qu'un message permet de faire : « Ouvrir » mène à une adresse de l'application, « Annuler » agit sur place */
export type ToastAction = { label: string } & ({ to: string } | { run: () => void });

export interface Toast {
  id: number;
  message: string;
  tone: ToastTone;
  action?: ToastAction;
}

export const toasts = ref<Toast[]>([]);
let nextId = 1;

export function toast(...said: Parameters<typeof show>): void {
  show(...said);
}
function show(
  message: string,
  tone: ToastTone = 'ok',
  durationMs?: number,
  action?: ToastAction,
): number {
  const id = nextId++;
  // Le même message remplace le précédent, sauf s'il porte une action : chaque « Annuler » vaut pour un geste
  const others = toasts.value.filter((item) => item.action || item.message !== message);
  toasts.value = [...others.slice(-3), { id, message, tone, action }];
  // Le temps de lire, et de cliquer s'il y a une action
  const fallback = tone === 'danger' ? 8000 : action ? 7000 : Math.max(3500, message.length * 65);
  window.setTimeout(expire, durationMs ?? fallback, id);
  return id;
}

/** Un message avec « Annuler », ou un autre geste. La réponse arrive au clic, ou quand le message s'en va. */
export function toastWithUndo(
  message: string,
  label = tr('Annuler'),
): { id: number; answer: Promise<boolean> } {
  let clicked = false;
  const run = () => (clicked = true);
  const id = show(message, 'ok', undefined, { label, run });
  const answer = new Promise<boolean>((resolve) => {
    const stop = watch(toasts, (all) => {
      if (all.some((item) => item.id === id)) return;
      stop();
      resolve(clicked);
    });
  });
  return { id, answer };
}

/** Rien ne s'efface sous la souris ou sous le focus */
function expire(id: number): void {
  if (document.querySelector('.toasts:is(:hover, :focus-within)'))
    window.setTimeout(expire, 1000, id);
  else dismissToast(id);
}

export function dismissToast(id: number): void {
  toasts.value = toasts.value.filter((item) => item.id !== id);
}

/** Copie un texte et le dit ; faux si le navigateur refuse */
export async function copyText(value: string, done: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    toast(done);
    return true;
  } catch {
    toast(tr('Copie impossible dans ce navigateur'), 'danger');
    return false;
  }
}

/** Clic sur une adresse e-mail ou un numéro : copié au lieu d'ouvrir la messagerie ou le téléphone */
export async function copyContact(kind: 'email' | 'phone', value: string): Promise<void> {
  await copyText(value, kind === 'email' ? tr('Adresse e-mail copiée') : tr('Numéro copié'));
}

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Action destructive : bouton rouge */
  danger?: boolean;
  /** Champ texte facultatif (ex. raison de « ne plus contacter ») */
  input?: { label: string; value: string; maxLength?: number };
  checkbox?: { label: string; checked: boolean };
  /** Date et heure obligatoires, au format d'un champ `datetime-local` */
  dateTime?: { label: string };
}

interface DialogState extends ConfirmOptions {
  /** Change à chaque question : deux de suite n'ont pas la même boîte */
  id: number;
  open: boolean;
  value: string;
  checked: boolean;
  resolve: ((answer: { value: string; checked: boolean } | null) => void) | null;
}

export const dialog = reactive<DialogState>({
  id: 0,
  open: false,
  title: '',
  value: '',
  checked: false,
  resolve: null,
});

/** Pose la question ; rend la valeur du champ (vide s'il n'y en a pas) si c'est oui, null si c'est non */
export async function ask(options: ConfirmOptions): Promise<string | null> {
  return (await askWithChoice(options))?.value ?? null;
}

export function askWithChoice(
  options: ConfirmOptions,
): Promise<{ value: string; checked: boolean } | null> {
  dialog.resolve?.(null);
  return new Promise((resolve) => {
    Object.assign(dialog, {
      message: undefined,
      confirmLabel: undefined,
      cancelLabel: undefined,
      danger: false,
      input: undefined,
      checkbox: undefined,
      dateTime: undefined,
      ...options,
      id: dialog.id + 1,
      open: true,
      value: options.input?.value ?? '',
      checked: options.checkbox?.checked ?? false,
      resolve,
    });
  });
}

export async function confirmAction(options: ConfirmOptions): Promise<boolean> {
  return (await ask(options)) !== null;
}

export function closeDialog(confirmed: boolean): void {
  const resolve = dialog.resolve;
  dialog.open = false;
  dialog.resolve = null;
  resolve?.(confirmed ? { value: dialog.value, checked: dialog.checked } : null);
}

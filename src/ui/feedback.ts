/** Shared action feedback: short messages (ToastHost) and questions (ConfirmDialog), never alert, confirm or prompt */
import { reactive, ref, watch } from 'vue';

import { tr } from '../shared/i18n';

export type ToastTone = 'ok' | 'danger' | 'info';

/** What a message lets you do: “Open” leads to an address in the application, “Undo” acts in place */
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
  // The same message replaces the previous one, unless it carries an action: each “Undo” applies to one action
  const others = toasts.value.filter((item) => item.action || item.message !== message);
  toasts.value = [...others.slice(-3), { id, message, tone, action }];
  // Time to read, and to click if there is an action
  const fallback = tone === 'danger' ? 8000 : action ? 7000 : Math.max(3500, message.length * 65);
  window.setTimeout(expire, durationMs ?? fallback, id);
  return id;
}

/** A message with “Undo”, or another action. The answer comes on click, or when the message goes away. */
export function toastWithUndo(
  message: string,
  label = tr('Cancel'),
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

/** Nothing disappears under the mouse or under focus */
function expire(id: number): void {
  if (document.querySelector('.toasts:is(:hover, :focus-within)'))
    window.setTimeout(expire, 1000, id);
  else dismissToast(id);
}

export function dismissToast(id: number): void {
  toasts.value = toasts.value.filter((item) => item.id !== id);
}

/** Copies a text and says so; false if the browser refuses */
export async function copyText(value: string, done: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    toast(done);
    return true;
  } catch {
    toast(tr('Copying isn’t possible in this browser'), 'danger');
    return false;
  }
}

/** Click on an email address or a number: copied instead of opening the mail app or the phone */
export async function copyContact(kind: 'email' | 'phone', value: string): Promise<void> {
  await copyText(value, kind === 'email' ? tr('Email address copied') : tr('Phone number copied'));
}

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Destructive action: red button */
  danger?: boolean;
  /** Optional text field (e.g. reason for “do not contact”) */
  input?: { label: string; value: string; maxLength?: number };
  checkbox?: { label: string; checked: boolean };
  /** Required date and time, in the format of a `datetime-local` field */
  dateTime?: { label: string };
}

interface DialogState extends ConfirmOptions {
  /** Changes with each question: two in a row don't get the same dialog */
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

/** Asks the question; returns the field value (empty if there is none) if yes, null if no */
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

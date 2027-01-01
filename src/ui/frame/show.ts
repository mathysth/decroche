/** Runs the compiled code of a module and shows the requested view */
import * as Vue from 'vue';

import type { AppCode, FrameContext, ToFrame } from '../../shared/module-frame';
import { KIT_COMPONENTS } from '../../shared/kit';
import { addMessages, tr, trServer } from '../../shared/i18n';
import ConfirmDialog from '../components/ConfirmDialog.vue';
import { dialog } from '../feedback';
import { kit } from '../kit';
import { context, keptValues, setKitHost, splits, type KitEvent } from '../kit/host';
import { send } from './main';

/* ---- Ask the application ---------------------------------------------------------------------------------------------- */
const waiting = new Map<
  number,
  { resolve: (value: unknown) => void; reject: (e: Error) => void }
>();
let lastCall = 0;
const listeners = new Map<string, Set<(event: KitEvent) => void>>();

setKitHost({
  call: (method, input) =>
    new Promise((resolve, reject) => {
      const id = (lastCall += 1);
      waiting.set(id, { resolve, reject });
      // A Vue reactive object doesn't pass as is in a message; a file does
      const files = Object.entries(input ?? {}).filter(([, value]) => value instanceof Blob);
      const plain = JSON.parse(JSON.stringify(input ?? {})) as object;
      send({ type: 'call', id, method, input: { ...plain, ...Object.fromEntries(files) } });
    }),
  on(name, run) {
    const all = listeners.get(name) ?? new Set();
    listeners.set(name, all.add(run));
    return () => all.delete(run);
  },
});

window.addEventListener('message', ({ source, data }: MessageEvent<ToFrame>) => {
  if (source !== window.parent) return;
  if (data.type === 'move') move(data.context);
  else if (data.type === 'kept') keptValues[data.key] = data.value;
  else if (data.type === 'place') place(data);
  else if (data.type === 'answer') {
    const call = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.ok) call?.resolve(data.value);
    // A sentence from its server.js is translated like the module's other texts
    else call?.reject(new Error(trServer(data.error)));
  } else if (data.type === 'event') {
    const { name, clientId, data: detail } = data;
    listeners.get(name)?.forEach((run) => run({ name, clientId, data: detail }));
  }
});

/** “detail/12” then “detail/13”: a fresh view, except for a two-column page, which keeps its list */
const turn = Vue.ref(0);
function move(next: FrameContext): void {
  if (!splits.mounted && next.rest.join('/') !== context.value.rest.join('/')) turn.value += 1;
  context.value = next;
}

function place({ left, top, width }: Extract<ToFrame, { type: 'place' }>): void {
  const { classList, style } = document.documentElement;
  classList.add('block');
  for (const [name, value] of Object.entries({ left, top, width }))
    style.setProperty(`--block-${name}`, `${value}px`);
  // The open list follows its button
  window.dispatchEvent(new Event('resize'));
}

/* ---- What's wrong ----------------------------------------------------------------------------------------------------- */
const EXTENSION = /\b(?:chrome|moz|safari|safari-web)-extension:\/\//;
/**
 * Browser extensions (wallets, translators…) run in this frame too. What breaks in one of them is no business of the module,
 * nor of the AI that repairs it: the place where the error was born tells them apart.
 */
function isForeign(error: unknown, file = ''): boolean {
  const stack = (error as { stack?: unknown } | null)?.stack;
  const born = String(stack ?? '')
    .split('\n')
    .find((line) => /^\s*at |@/.test(line));
  return EXTENSION.test(born ?? file);
}
/** Core errors are sentences already; those of the code say where to look */
function report(error: unknown, where: string | null, file?: string): void {
  const message = error instanceof Error ? error.message : String(error);
  // Browser noise, not an error of the module
  if (message.startsWith('ResizeObserver loop') || isForeign(error, file)) return;
  console.error(error);
  send({ type: 'error', message, where });
}
window.addEventListener('error', (event) =>
  report(event.error ?? event.message, null, event.filename),
);
window.addEventListener('unhandledrejection', (event) => report(event.reason, null));

/* ---- The view ----------------------------------------------------------------------------------------------------------- */
interface Built {
  views: Record<string, Vue.Component>;
}
function load({ js, css }: AppCode): Built {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
  // “decroche” is read here, “vue” through `require`: the server compiler refuses any other import
  Object.assign(globalThis, { __decroche: kit });
  const module = { exports: {} as Built };
  new Function('module', 'exports', 'require', js)(module, module.exports, (name: string) => {
    if (name !== 'vue') throw new Error(tr('“{name}” does not exist here.', { name }));
    return Vue;
  });
  return module.exports;
}

/** All the room, and it is what scrolls; otherwise a block in a page */
const isFull = (): boolean => context.value.view.startsWith('page:') || !!context.value.tab;

export function show(start: Extract<ToFrame, { type: 'start' }>): void {
  const { code } = start;
  context.value = start.context;
  Object.assign(keptValues, start.kept);
  addMessages(code.texts, true);
  const { views } = load(code);
  // Another client starts again from a fresh view
  const viewKey = Vue.computed(() =>
    [context.value.view, context.value.client?.id, turn.value].join(' '),
  );
  const app = Vue.createApp({
    setup: () => () => {
      const view = views[context.value.view];
      return [
        // A sale is a Mist card: its buttons and fields take the colors that read on it
        Vue.h(
          'div',
          { class: ['module-root', { full: isFull(), 'on-soft': context.value.view === 'sale' }] },
          [
            view
              ? Vue.h(view, { key: viewKey.value })
              : Vue.h('p', { class: 'muted' }, tr('This page does not exist in this module.')),
          ],
        ),
        dialog.open ? Vue.h(ConfirmDialog, { key: dialog.id }) : null,
      ];
    },
  });
  for (const { name } of KIT_COMPONENTS) app.component(name, kit[name] as Vue.Component);
  app.config.errorHandler = (error, _, info) => report(error, info);
  app.config.warnHandler = () => undefined;
  const root = document.querySelector<HTMLElement>('#app')!;
  app.mount(root);
  void Vue.nextTick(() => send({ type: 'shown' }));
  Vue.watch(viewKey, () => (root.firstElementChild!.scrollTop = 0), { flush: 'post' });
  follow(root);
}

/* ---- Room and keyboard ------------------------------------------------------------------------------------------------- */
/**
 * A block (on a client, a found company) has a frame as wide as the screen, clipped around it: it draws itself there as
 * in the page. When a list or a dialog opens, the frame goes in front of everything and it gets the room it needs.
 */
function follow(root: HTMLElement): void {
  let height = 0;
  let over = false;
  const measure = () => {
    const needed = Math.ceil(root.firstElementChild?.getBoundingClientRect().height ?? 0);
    if (needed !== height) send({ type: 'height', height: (height = needed) });
  };
  new ResizeObserver(measure).observe(root.firstElementChild!);
  new MutationObserver(() => {
    const open = !!document.querySelector('body > .scrim, body > .ui-pop, #app > .scrim');
    if (open !== over) send({ type: 'over', on: (over = open) });
  }).observe(document.body, { childList: true });
  window.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || !(event.metaKey || event.ctrlKey)) return;
    // Copy, paste, select all, undo stay with the text
    if (event.key.toLowerCase() !== 'k') return;
    event.preventDefault();
    send({
      type: 'key',
      key: event.key,
      meta: event.metaKey,
      ctrl: event.ctrlKey,
      shift: event.shiftKey,
    });
  });
}

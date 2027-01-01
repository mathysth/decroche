/** Exécute le code compilé d'un module et montre la vue demandée */
import * as Vue from 'vue';

import type { AppCode, FrameContext, ToFrame } from '../../shared/module-frame';
import { KIT_COMPONENTS } from '../../shared/kit';
import { addMessages, tr, trServer } from '../../shared/i18n';
import ConfirmDialog from '../components/ConfirmDialog.vue';
import { dialog } from '../feedback';
import { kit } from '../kit';
import { context, keptValues, setKitHost, splits, type KitEvent } from '../kit/host';
import { send } from './main';

/* ---- Demander à l'application ----------------------------------------------------------------------------------------- */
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
      // Un objet réactif de Vue ne passe pas tel quel dans un message ; un fichier, si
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
    // Une phrase de son server.js se traduit comme les autres textes du module
    else call?.reject(new Error(trServer(data.error)));
  } else if (data.type === 'event') {
    const { name, clientId, data: detail } = data;
    listeners.get(name)?.forEach((run) => run({ name, clientId, data: detail }));
  }
});

/** « detail/12 » puis « detail/13 » : une vue neuve, sauf une page à deux colonnes, qui garde sa liste */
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
  // La liste ouverte suit son bouton
  window.dispatchEvent(new Event('resize'));
}

/* ---- Ce qui ne va pas ------------------------------------------------------------------------------------------------- */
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

/* ---- La vue ------------------------------------------------------------------------------------------------------------- */
interface Built {
  views: Record<string, Vue.Component>;
}
function load({ js, css }: AppCode): Built {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
  // « decroche » se lit ici, « vue » par `require` : le compilateur du serveur refuse tout autre import
  Object.assign(globalThis, { __decroche: kit });
  const module = { exports: {} as Built };
  new Function('module', 'exports', 'require', js)(module, module.exports, (name: string) => {
    if (name !== 'vue') throw new Error(tr('« {name} » n’existe pas ici.', { name }));
    return Vue;
  });
  return module.exports;
}

/** Toute la place, et c'est elle qui défile ; sinon un bloc dans une page */
const isFull = (): boolean => context.value.view.startsWith('page:') || !!context.value.tab;

export function show(start: Extract<ToFrame, { type: 'start' }>): void {
  const { code } = start;
  context.value = start.context;
  Object.assign(keptValues, start.kept);
  addMessages(code.texts, true);
  const { views } = load(code);
  // Un autre client repart d'une vue neuve
  const viewKey = Vue.computed(() =>
    [context.value.view, context.value.client?.id, turn.value].join(' '),
  );
  const app = Vue.createApp({
    setup: () => () => {
      const view = views[context.value.view];
      return [
        // Une vente est une carte Brume : ses boutons et ses champs prennent les couleurs qui s'y lisent
        Vue.h(
          'div',
          { class: ['module-root', { full: isFull(), 'on-soft': context.value.view === 'sale' }] },
          [
            view
              ? Vue.h(view, { key: viewKey.value })
              : Vue.h('p', { class: 'muted' }, tr('Cette page n’existe pas dans ce module.')),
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

/* ---- Place et clavier -------------------------------------------------------------------------------------------------- */
/**
 * Un bloc (sur un client, une entreprise trouvée) a un cadre large comme l'écran, coupé autour de lui : il s'y dessine comme
 * dans la page. Quand une liste ou une fenêtre s'ouvre, le cadre passe devant tout et elle a la place qu'il lui faut.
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
    // Copier, coller, tout choisir, annuler restent au texte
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

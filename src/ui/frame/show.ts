/** Exécute le code compilé d'un module et montre la vue demandée */
import * as Vue from 'vue';

import type { AppCode, FrameContext, ToFrame } from '../../shared/module-frame';
import { KIT_COMPONENTS } from '../../shared/kit';
import { addMessages, tr } from '../../shared/i18n';
import ConfirmDialog from '../components/ConfirmDialog.vue';
import { dialog } from '../feedback';
import { kit } from '../kit';
import { context, setKitHost, type KitEvent } from '../kit/host';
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
      // Un objet réactif de Vue ne passe pas tel quel dans un message
      send({ type: 'call', id, method, input: JSON.parse(JSON.stringify(input ?? {})) });
    }),
  on(name, run) {
    const all = listeners.get(name) ?? new Set();
    listeners.set(name, all.add(run));
    return () => all.delete(run);
  },
});

window.addEventListener('message', ({ source, data }: MessageEvent<ToFrame>) => {
  if (source !== window.parent) return;
  if (data.type === 'move') context.value = data.context;
  else if (data.type === 'place') place(data);
  else if (data.type === 'answer') {
    const call = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.ok) call?.resolve(data.value);
    else call?.reject(new Error(data.error));
  } else if (data.type === 'event') {
    const { name, clientId, data: detail } = data;
    listeners.get(name)?.forEach((run) => run({ name, clientId, data: detail }));
  }
});

function place({ left, top, width }: Extract<ToFrame, { type: 'place' }>): void {
  const { classList, style } = document.documentElement;
  classList.add('block');
  for (const [name, value] of Object.entries({ left, top, width }))
    style.setProperty(`--block-${name}`, `${value}px`);
  // La liste ouverte suit son bouton
  window.dispatchEvent(new Event('resize'));
}

/* ---- Ce qui ne va pas ------------------------------------------------------------------------------------------------- */
/** Les erreurs du core sont déjà des phrases ; celles du code disent où chercher */
function report(error: unknown, where: string | null): void {
  const message = error instanceof Error ? error.message : String(error);
  // Bruit du navigateur, pas une erreur du module
  if (message.startsWith('ResizeObserver loop')) return;
  console.error(error);
  send({ type: 'error', message, where });
}
window.addEventListener('error', (event) => report(event.error ?? event.message, null));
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

export function show(code: AppCode, start: FrameContext): void {
  context.value = start;
  addMessages(code.texts, true);
  const { views } = load(code);
  const app = Vue.createApp({
    setup: () => () => {
      const view = views[context.value.view];
      return [
        Vue.h('div', { class: 'module-root', 'data-view': context.value.view }, [
          view
            ? Vue.h(view, { key: context.value.view })
            : Vue.h('p', { class: 'muted' }, tr('Cette page n’existe pas dans ce module.')),
        ]),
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

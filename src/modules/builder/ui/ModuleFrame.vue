<script setup lang="ts">
/**
 * La page isolée d'un module, et ce qui lui répond. Elle n'a ni session ni réseau : chaque demande arrive ici, part au core
 * avec les droits du module, ou se fait sur place (`ui.*`). Un nouveau code repart d'une page neuve.
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { PickClientDialog, Spinner } from '../../../sdk/components';
import {
  confirmAction,
  copyText,
  errorMessage,
  leadName,
  toast,
  tr,
  type AppCode,
  type FrameContext,
  type FromFrame,
  type ToFrame,
} from '../../../sdk/ui';
import { eventPermission, safeUrl } from '../../../sdk/shared';

import { editPageOf, pageOf } from './apps';
import { useLiveEvents } from './live';

const props = defineProps<{
  id: string;
  title: string;
  code: AppCode;
  context: FrameContext;
  call: (method: string, input: unknown) => Promise<unknown>;
  /** Prend la hauteur de son contenu ; sinon toute la place */
  fit?: boolean;
  /** Dans l'éditeur : changer de page y reste */
  preview?: boolean;
}>();
const emit = defineEmits<{
  shown: [];
  error: [problem: { message: string; where: string | null }];
  /** Dans l'éditeur, une page du module */
  go: [to: string];
  /** Dépliez-moi : j'ai déjà quelque chose à montrer */
  reveal: [];
}>();

const router = useRouter();
const box = ref<HTMLElement | null>(null);
const frame = ref<HTMLIFrameElement | null>(null);
const shown = ref(false);
const height = ref(0);
/** Change avec le code : le navigateur jette la page d'avant et tout ce qui y tournait */
const turn = ref(0);
/** Les réponses d'une page jetée ne vont pas dans la suivante */
let current = 0;

// `*` : une page isolée n'a pas d'origine à nommer. Elle seule reçoit le message, et ne peut pas aller sur un autre site.
const send = (message: ToFrame) => frame.value?.contentWindow?.postMessage(message, '*');
const plain = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

watch(
  () => props.code,
  () => {
    turn.value += 1;
    over.value = false;
    current += 1;
    shown.value = false;
  },
);
watch(
  () => props.context,
  (context) => shown.value && send({ type: 'move', context: plain(context) }),
  { deep: true },
);
useLiveEvents(({ name, clientId, data }) => {
  const wanted = eventPermission(name);
  if (!wanted || props.code.permissions.includes(wanted))
    send({ type: 'event', name, clientId, data });
});

/* ---- La place d'un bloc (ui/frame/show.ts) ------------------------------------------------------------------------------- */
/** Une liste ou une fenêtre du module est ouverte : son cadre passe devant toute l'application */
const over = ref(false);
function place(): void {
  if (!props.fit || !box.value) return;
  const { left, top, width } = box.value.getBoundingClientRect();
  send({ type: 'place', width, ...(over.value ? { left, top } : { left: 0, top: 0 }) });
}
function setOver(on: boolean): void {
  const element = frame.value;
  if (!props.fit || !element || on === over.value) return;
  over.value = on;
  if (on) {
    // Au-dessus de tout, quel que soit l'endroit où il est : le navigateur ne recharge pas la page isolée
    element.popover = 'manual';
    element.showPopover();
  } else element.popover = null;
  place();
}
const sizes = new ResizeObserver(place);

/* ---- Ce que fait l'application sans le serveur (UI_METHODS) ------------------------------------------------------------ */
const text = (value: unknown, max = 2000): string =>
  (typeof value === 'string' || typeof value === 'number' ? String(value) : '').slice(0, max);
const picking = ref<((client: { id: number; name: string } | null) => void) | null>(null);
function picked(client: { id: number; name: string } | null): void {
  picking.value?.(client);
  picking.value = null;
}

function go(asked: string, replace: boolean): void {
  const { view, rest } = props.context;
  // Un choix gardé dans l'adresse : la même page
  const to = asked.startsWith('?')
    ? [view.replace(/^page:/, ''), ...rest].filter(Boolean).join('/') + asked
    : // La première page du module
      asked.replace(/^\.\//, '');
  const open = (path: string) => void (replace ? router.replace(path) : router.push(path));
  if (!to.startsWith('/')) {
    if (props.preview) emit('go', to);
    else open(pageOf(props.id, to));
  } else if (props.preview)
    toast(tr('Une fois en ligne, ça ouvre une autre page de Décroche.'), 'info');
  // Jamais un autre site : « //exemple.com » n'est pas une page d'ici
  else if (!to.startsWith('//')) open(to);
}
function download(name: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: type || 'text/plain' }));
  Object.assign(document.createElement('a'), { href: url, download: name || 'export.txt' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
async function here(method: string, input: Record<string, unknown>): Promise<unknown> {
  switch (method) {
    case 'ui.toast':
      return toast(text(input.text, 300), input.tone === 'danger' ? 'danger' : 'ok');
    case 'ui.confirm':
      return confirmAction({
        title: text(input.title, 200),
        message: text(input.text) || undefined,
        confirmLabel: text(input.yes, 60) || undefined,
        danger: input.danger === true,
      });
    case 'ui.go':
      return go(text(input.to, 500), input.replace === true);
    case 'ui.open': {
      const url = safeUrl(text(input.url));
      if (!props.code.permissions.includes('web'))
        throw new Error(tr('Ajoute « web » à permissions pour ouvrir un site.'));
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    case 'ui.reveal':
      return emit('reveal');
    case 'ui.edit':
      return void router.push(editPageOf(props.id));
    case 'ui.pickClient':
      picked(null);
      return new Promise((resolve) => (picking.value = resolve));
    case 'ui.download':
      return download(
        text(input.name, 200),
        typeof input.content === 'string' ? input.content : '',
        text(input.type, 100),
      );
    case 'ui.copy':
      return void (await copyText(text(input.text, 100_000), tr('Copié')));
    default:
      throw new Error(tr('« {name} » n’existe pas dans le core.', { name: method }));
  }
}
async function answer(id: number, method: string, input: unknown): Promise<void> {
  const mine = current;
  let message: ToFrame;
  try {
    const value = method.startsWith('ui.')
      ? await here(method, (input ?? {}) as Record<string, unknown>)
      : await props.call(method, input);
    message = { type: 'answer', id, ok: true, value: value ?? null };
  } catch (error) {
    message = { type: 'answer', id, ok: false, error: errorMessage(error) };
  }
  if (mine === current) send(message);
}

/* ---- Ce qu'elle dit ------------------------------------------------------------------------------------------------------ */
function onMessage({ source, data }: MessageEvent<FromFrame>): void {
  if (!frame.value || source !== frame.value.contentWindow) return;
  switch (data?.type) {
    case 'ready':
      return void send({ type: 'start', code: plain(props.code), context: plain(props.context) });
    case 'over':
      return setOver(data.on === true);
    case 'shown':
      shown.value = true;
      place();
      // La personne a pu changer de page pendant le chargement
      send({ type: 'move', context: plain(props.context) });
      return emit('shown');
    case 'height':
      height.value = Math.min(4000, Math.max(0, Number(data.height) || 0));
      return;
    case 'error':
      shown.value = true;
      return emit('error', { message: text(data.message), where: text(data.where, 200) || null });
    case 'call':
      return void answer(data.id, String(data.method), data.input);
    case 'key':
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: text(data.key, 20),
          metaKey: data.meta === true,
          ctrlKey: data.ctrl === true,
          shiftKey: data.shift === true,
          bubbles: true,
          cancelable: true,
        }),
      );
  }
}
onMounted(() => {
  window.addEventListener('message', onMessage);
  window.addEventListener('resize', place);
  sizes.observe(box.value!);
});
onBeforeUnmount(() => {
  sizes.disconnect();
  window.removeEventListener('resize', place);
  window.removeEventListener('message', onMessage);
  picked(null);
});
</script>

<template>
  <div
    ref="box"
    class="module-frame"
    :class="{ fit }"
    :style="fit ? { height: `${height}px` } : undefined"
  >
    <iframe
      :key="turn"
      ref="frame"
      src="/module-frame.html"
      sandbox="allow-scripts allow-forms allow-modals allow-downloads"
      allow="fullscreen; clipboard-write"
      :title="title"
      :class="{ waiting: !shown }"
    ></iframe>
    <div v-if="!shown" class="wait"><Spinner /></div>
    <PickClientDialog
      v-if="picking"
      :title="tr('Quel client ?')"
      @pick="picked({ id: $event.id, name: leadName($event) })"
      @close="picked(null)"
    />
  </div>
</template>

<style scoped>
.module-frame {
  position: relative;
  display: flex;
  flex: 1;
  min-width: 0;
  min-height: 0;
}

.fit {
  flex: none;
  min-height: 44px;
  overflow: clip;
}

iframe {
  width: 100%;
  height: 100%;
  border: 0;
  background: transparent;
  color-scheme: light;
}

.fit iframe {
  flex: none;
  width: 100vw;
}

iframe[popover] {
  position: fixed;
  inset: 0;
  width: 100vw;
  height: 100dvh;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: 0;
  /* La page reste visible derrière */
  background: transparent;
}

iframe.waiting {
  opacity: 0;
}

.wait {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: var(--muted);
}
</style>

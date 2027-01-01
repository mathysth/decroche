<script lang="ts">
export interface FrameProblem {
  message: string;
  where: string | null;
  /** HTTP status, when the core refused a call; the page may well have shown it as its own error */
  status?: number;
}
</script>

<script setup lang="ts">
/**
 * A module's isolated page, and what answers it. It has neither session nor network: every request arrives here, goes
 * to the core with the module's permissions, or is done on the spot (`ui.*`). New code starts again from a fresh page.
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { FileViewer, Spinner, SplitToggle } from '../../../sdk/components';
import {
  api,
  ApiError,
  confirmAction,
  copyText,
  dismissToast,
  errorMessage,
  leadName,
  leads,
  leadsLoaded,
  loadLeads,
  placeDraft,
  richTextExcerpt,
  thumbOf,
  toast,
  toastWithUndo,
  tr,
  unsentMail,
  usePane,
  useSplit,
  useUnsaved,
  type AppCode,
  type FrameContext,
  type FromFrame,
  type LeadDetail,
  type ToFrame,
} from '../../../sdk/ui';
import {
  eventPermission,
  FILE_BYTES,
  safeUrl,
  type MailLine,
  type ModuleFile,
} from '../../../sdk/shared';

import { editPageOf, liveApps, pageOf } from './apps';
import { askedBy, type Asked } from './asked';
import AskedDialog from './AskedDialog.vue';
import { layHtml } from './html';
import { keep, keptBy } from './kept';
import { useLiveEvents } from './live';

const props = defineProps<{
  id: string;
  title: string;
  code: AppCode;
  context: FrameContext;
  /** Who it talks to: the live module (`liveUrl`), or its draft in the editor */
  address: string;
  /** Takes the height of its content; otherwise all the room */
  fit?: boolean;
  /** In the editor: changing page stays there */
  preview?: boolean;
}>();
const emit = defineEmits<{
  shown: [];
  error: [problem: FrameProblem];
  /** In the editor: drawn, with every answer it asked for */
  settled: [];
  /** In the editor, a page of the module */
  go: [to: string];
  /** Unfold me: I already have something to show */
  reveal: [];
}>();

const router = useRouter();
/** A site only opens from here with the “web” permission */
const opensSites = computed(() => props.code.permissions.includes('web'));
const ALLOWED = 'allow-scripts allow-forms allow-modals allow-downloads';
/** An opened page may put the cursor in its first field; a block does not take it from the surrounding page */
const CAN = 'fullscreen; clipboard-write';
const box = ref<HTMLElement | null>(null);
const frame = ref<HTMLIFrameElement | null>(null);
const shown = ref(false);
const height = ref(0);
/**
 * A block with nothing to say disappears along with its title (DetailsPanel). A moment of grace: it may be reading its
 * data.
 */
const nothing = ref(false);
let wait = 0;
watch([shown, height], () => {
  window.clearTimeout(wait);
  if (props.fit && shown.value && !height.value)
    wait = window.setTimeout(() => (nothing.value = true), 400);
  else nothing.value = false;
});
/** Changes with the code: the browser throws away the previous page and everything that was running in it */
const turn = ref(0);
/** Responses from a thrown-away page don't go into the next one */
let current = 0;

// `*`: an isolated page has no origin to name. Only it receives the message, and it cannot go to another site.
const send = (message: ToFrame) => frame.value?.contentWindow?.postMessage(message, '*');
const plain = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

watch(
  () => props.code,
  () => {
    turn.value += 1;
    over.value = false;
    current += 1;
    pending = 0;
    window.clearTimeout(quiet);
    leave();
    shown.value = false;
  },
);
/* ---- A two-column page (<Split>): the width of its list and the button that collapses it are here ------- */
const columns = useSplit(props.id);
const split = reactive({ on: false, open: false });
usePane(() => split.open);

const context = computed<FrameContext>(() => ({
  ...props.context,
  split: { width: columns.width.value, collapsed: columns.collapsed.value },
}));
watch(context, (next) => shown.value && send({ type: 'move', context: plain(next) }), {
  deep: true,
});

/* ---- What it keeps in this browser -------- */
const kept = keptBy(props.id);
/** Came from this page: sending it back would erase what is being typed there in the meantime */
const known = new Map<string, string>();
watch(kept, (values) => {
  for (const [key, value] of Object.entries(values)) {
    const text = JSON.stringify(value);
    if (known.get(key) === text) continue;
    known.set(key, text);
    if (shown.value) send({ type: 'kept', key, value: plain(value) });
  }
});
useLiveEvents(({ name, clientId, data }) => {
  const wanted = eventPermission(name);
  if (!wanted || props.code.permissions.includes(wanted))
    send({ type: 'event', name, clientId, data });
});

/* ---- A block's spot (ui/frame/show.ts) ----------------------------------------------------------------------------------- */
/** A list or dialog of the module is open: its frame goes in front of the whole application */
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
    // On top of everything, wherever it is: the browser does not reload the isolated page
    element.popover = 'manual';
    element.showPopover();
  } else element.popover = null;
  place();
}
const sizes = new ResizeObserver(place);

/* ---- What the application does without the server (UI_METHODS) --------------------------------------------------------- */
const text = (value: unknown, max = 2000): string =>
  (typeof value === 'string' || typeof value === 'number' ? String(value) : '').slice(0, max);
/** A Décroche dialog it opened */
const asking = ref<{ asked: Asked; resolve: (answer: unknown) => void } | null>(null);
function answered(value: unknown): void {
  asking.value?.resolve(value);
  asking.value = null;
}
async function ask(method: string, input: Record<string, unknown>): Promise<unknown> {
  answered(null);
  const wanted = method === 'ui.addClient' ? 'clients:write' : 'sales:write';
  if (method !== 'ui.pickClient' && !props.code.permissions.includes(wanted))
    throw new Error(
      tr('Ajoute « {right} » à permissions pour ouvrir cette fenêtre.', { right: wanted }),
    );
  const asked = await askedBy(method, input);
  return new Promise((resolve) => (asking.value = { asked, resolve }));
}
/** It holds a text not saved yet */
const unsaved = ref(false);
useUnsaved(() => unsaved.value);

function go(asked: string, replace: boolean): void {
  const { view, rest } = props.context;
  // A choice kept in the address: the same page
  const to = asked.startsWith('?')
    ? [view.replace(/^page:/, ''), ...rest].filter(Boolean).join('/') + asked
    : // The module's first page
      asked.replace(/^\.\//, '');
  const open = (path: string) => void (replace ? router.replace(path) : router.push(path));
  if (!to.startsWith('/')) {
    if (props.preview) emit('go', to);
    else open(pageOf(props.id, to));
  } else if (props.preview)
    toast(tr('Une fois en ligne, ça ouvre une autre page de Décroche.'), 'info');
  // Never another site: “//exemple.com” is not a page from here
  else if (!to.startsWith('//')) open(to);
}
function download(name: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: type || 'text/plain' }));
  Object.assign(document.createElement('a'), { href: url, download: name || 'export.txt' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
async function writeEmail(id: number, subject: string, body: string): Promise<void> {
  if (!props.code.permissions.includes('clients:write'))
    throw new Error(tr('Ajoute « clients:write » à permissions pour préparer un e-mail.'));
  const { blockedBy, role } = await api.get<LeadDetail>(`/leads/${id}`);
  if (blockedBy.length || role === 'ne_plus_contacter')
    throw new Error(tr('Ce client ne veut plus être contacté.'));
  placeDraft(id, { subject, body });
  void router.push({ path: `/clients/${id}`, query: { write: 'mail' } });
}

/* Its files: their content does not go through its code */
function fileUrl({ id, mail }: Record<string, unknown>): string {
  if (!mail) return `/api${props.address}/files/${Number(id)}`;
  const { boxId, folder, uid, index } = mail as Record<string, unknown>;
  return `/api${props.address}/mail/${Number(boxId)}/${folder === 'sent' ? 'sent' : 'inbox'}/${Number(uid)}/${Number(index)}`;
}
const viewing = ref<{ file: { name: string; size: number }; url: string } | null>(null);
const named = (input: Record<string, unknown>) => ({
  name: text(input.name, 300),
  size: Number(input.size) || 0,
});
async function upload({ file, name, clientId }: Record<string, unknown>): Promise<ModuleFile> {
  if (!(file instanceof Blob)) throw new Error(tr('core.files.upload attend un fichier (file).'));
  const called = text(name, 1000) || (file instanceof File ? file.name : '');
  if (file.size > FILE_BYTES) throw new Error(tr('Ce fichier dépasse 25 Mo.'));
  const query = new URLSearchParams({
    name: called,
    ...(clientId ? { clientId: String(clientId) } : {}),
  });
  return (await api.upload<{ value: ModuleFile }>(`${props.address}/files?${query}`, file)).value;
}
/** What was started being written to its clients, from their conversations */
async function mailDrafts() {
  if (!props.code.permissions.includes('mail:read'))
    throw new Error(tr('Ajoute « mail:read » à permissions pour lire ces brouillons.'));
  if (!leadsLoaded.value) await loadLeads();
  return leads.value.flatMap((lead) => {
    const found = unsentMail(lead.id);
    return found
      ? {
          clientId: lead.id,
          clientName: leadName(lead),
          subject: found.subject.trim(),
          text: richTextExcerpt(found.body),
        }
      : [];
  });
}
/**
 * An email goes out in the person's name: they confirm it, except in a module shipped with Décroche and left as is,
 * whose “Send” button we know.
 */
async function maySend(input: Record<string, unknown>): Promise<boolean> {
  if (!props.preview && liveApps.value.find(({ id }) => id === props.id)?.original) return true;
  const { replyTo } = input as { replyTo?: { boxId: number; uid: number } };
  const [origin] = replyTo
    ? ((await callCore('mail.lines', { boxId: replyTo.boxId, uids: [replyTo.uid] })) as MailLine[])
    : [];
  return confirmAction({
    title: tr('Envoyer cet e-mail de ta part ?'),
    message: [
      origin
        ? tr('En réponse à {name}, « {subject} »', {
            name: origin.from.address,
            subject: origin.subject,
          })
        : tr('À {name}', { name: text(input.to, 254) }),
      tr('Objet : {subject}', { subject: text(input.subject, 300) }),
      text(input.body, 600),
    ].join('\n\n'),
    confirmLabel: tr('Envoyer'),
  });
}
/** An “Undo” acts in the module's page: it goes away with it */
const undoable = new Set<number>();
async function undone(message: string, label?: string): Promise<boolean> {
  const { id, answer } = toastWithUndo(message, label);
  undoable.add(id);
  return answer.finally(() => undoable.delete(id));
}
function leave(): void {
  undoable.forEach(dismissToast);
  answered(null);
  unsaved.value = false;
  viewing.value = null;
  Object.assign(split, { on: false, open: false });
}

async function here(method: string, input: Record<string, unknown>): Promise<unknown> {
  switch (method) {
    case 'ui.toast':
      return input.undo === true || input.action
        ? undone(text(input.text, 300), text(input.action, 60) || undefined)
        : toast(text(input.text, 300), input.tone === 'danger' ? 'danger' : 'ok');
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
    case 'ui.addClient':
    case 'ui.addSale':
    case 'ui.addPayment':
    case 'ui.editSeller':
      return ask(method, input);
    // For useUnsaved
    case 'ui.unsaved':
      return void (unsaved.value = input.on === true);
    // For kept
    case 'ui.keep': {
      const key = text(input.key, 80);
      known.set(key, JSON.stringify(input.value));
      return keep(props.id, key, input.value);
    }
    // For <Split>
    case 'ui.split':
      if (typeof input.width === 'number') columns.width.value = input.width;
      if (typeof input.on === 'boolean') split.on = input.on;
      if (typeof input.open === 'boolean') split.open = input.open;
      return;
    // For <Html>
    case 'ui.html':
      return layHtml(
        typeof input.html === 'string' ? input.html : '',
        (input.images ?? {}) as Record<string, string>,
        Math.max(1, Math.min(4000, Number(input.width) || 0)),
      );
    case 'ui.mailDrafts':
      return mailDrafts();
    case 'ui.writeEmail':
      return writeEmail(Number(input.clientId), text(input.subject, 300), text(input.body, 20_000));
    case 'ui.download':
      return download(
        text(input.name, 200),
        typeof input.content === 'string' ? input.content : '',
        text(input.type, 100),
      );
    case 'files.upload':
      return upload(input);
    case 'ui.openFile':
      // The server has it saved under its name, never opened
      return Object.assign(document.createElement('a'), {
        href: fileUrl(input),
        download: '',
      }).click();
    case 'ui.viewFile':
      return void (viewing.value = { file: named(input), url: fileUrl(input) });
    // For <FileThumb>
    case 'ui.fileThumb':
      return thumbOf(named(input).name, fileUrl(input));
    case 'ui.copy':
      return void (await copyText(text(input.text, 100_000), tr('Copié')));
    default:
      throw new Error(tr('« {name} » n’existe pas dans le core.', { name: method }));
  }
}
const callCore = async (method: string, input: unknown): Promise<unknown> =>
  (await api.post<{ value: unknown }>(`${props.address}/call`, { method, input })).value;
/** Calls without an answer yet, in the editor */
let pending = 0;
let quiet = 0;
/** One answer often leads to another call: a short silence says it is over */
function settle(): void {
  window.clearTimeout(quiet);
  if (props.preview && shown.value && !pending)
    quiet = window.setTimeout(() => emit('settled'), 900);
}
/** A call the core does not understand, or is not allowed: a mistake in the code, even when the page shows it politely */
function reportMisuse(method: string, error: unknown): void {
  const status = error instanceof ApiError ? error.status : 0;
  if (props.preview && (status === 422 || status === 403))
    emit('error', { message: errorMessage(error), where: `core.${method}`, status });
}
async function answer(id: number, method: string, input: unknown): Promise<void> {
  const mine = current;
  pending += 1;
  settle();
  let message: ToFrame;
  try {
    const given = (input ?? {}) as Record<string, unknown>;
    if (method === 'mail.send' && !(await maySend(given))) throw new Error(tr('Rien n’est parti.'));
    const value =
      method.startsWith('ui.') || method === 'files.upload'
        ? await here(method, given)
        : await callCore(method, input);
    message = { type: 'answer', id, ok: true, value: value ?? null };
  } catch (error) {
    message = { type: 'answer', id, ok: false, error: errorMessage(error) };
    if (mine === current) reportMisuse(method, error);
  }
  if (mine !== current) return;
  send(message);
  pending -= 1;
  settle();
}

/* ---- What it says -------------------------------------------------------------------------------------------------------- */
function onMessage({ source, data }: MessageEvent<FromFrame>): void {
  if (!frame.value || source !== frame.value.contentWindow) return;
  switch (data?.type) {
    case 'ready':
      for (const [key, value] of Object.entries(kept.value)) known.set(key, JSON.stringify(value));
      return void send({
        type: 'start',
        code: plain(props.code),
        context: plain(context.value),
        kept: plain(kept.value),
      });
    case 'over':
      return setOver(data.on === true);
    case 'shown':
      shown.value = true;
      place();
      // The person may have changed page while loading
      send({ type: 'move', context: plain(context.value) });
      settle();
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
  window.clearTimeout(wait);
  window.clearTimeout(quiet);
  window.removeEventListener('resize', place);
  window.removeEventListener('message', onMessage);
  leave();
});
</script>

<template>
  <div
    ref="box"
    class="module-frame"
    :class="{ fit, nothing }"
    :style="fit ? { height: `${height}px` } : undefined"
  >
    <iframe
      :key="turn"
      ref="frame"
      :src="opensSites ? '/module-frame.html?web' : '/module-frame.html'"
      :sandbox="opensSites ? `${ALLOWED} allow-popups allow-popups-to-escape-sandbox` : ALLOWED"
      :allow="fit ? CAN : `${CAN}; focus-without-user-activation`"
      :title="title"
      :class="{ waiting: !shown }"
    ></iframe>
    <div v-if="!shown" class="wait"><Spinner /></div>
    <SplitToggle v-if="split.on" v-model="columns.collapsed.value" />
    <AskedDialog v-if="asking" :asked="asking.asked" @done="answered" />
    <FileViewer v-if="viewing" v-bind="viewing" @close="viewing = null" />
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
  /* The 3px edge kept in the frame (see frame.css) does not shift what you read */
  margin-inline: -3px;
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
  /* The page stays visible behind */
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

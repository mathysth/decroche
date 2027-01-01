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
 * La page isolée d'un module, et ce qui lui répond. Elle n'a ni session ni réseau : chaque demande arrive ici, part au core
 * avec les droits du module, ou se fait sur place (`ui.*`). Un nouveau code repart d'une page neuve.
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
  /** À qui il parle : lui en ligne (`liveUrl`), ou son brouillon dans l'éditeur */
  address: string;
  /** Prend la hauteur de son contenu ; sinon toute la place */
  fit?: boolean;
  /** Dans l'éditeur : changer de page y reste */
  preview?: boolean;
}>();
const emit = defineEmits<{
  shown: [];
  error: [problem: FrameProblem];
  /** In the editor: drawn, with every answer it asked for */
  settled: [];
  /** Dans l'éditeur, une page du module */
  go: [to: string];
  /** Dépliez-moi : j'ai déjà quelque chose à montrer */
  reveal: [];
}>();

const router = useRouter();
/** Un site ne s'ouvre d'ici qu'avec la permission « web » */
const opensSites = computed(() => props.code.permissions.includes('web'));
const ALLOWED = 'allow-scripts allow-forms allow-modals allow-downloads';
/** Une page ouverte peut mettre le curseur dans son premier champ ; un bloc ne le prend pas à la page autour */
const CAN = 'fullscreen; clipboard-write';
const box = ref<HTMLElement | null>(null);
const frame = ref<HTMLIFrameElement | null>(null);
const shown = ref(false);
const height = ref(0);
/** Un bloc sans rien à dire disparaît avec son titre (DetailsPanel). Un instant de grâce : il lit peut-être ses données. */
const nothing = ref(false);
let wait = 0;
watch([shown, height], () => {
  window.clearTimeout(wait);
  if (props.fit && shown.value && !height.value)
    wait = window.setTimeout(() => (nothing.value = true), 400);
  else nothing.value = false;
});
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
    pending = 0;
    window.clearTimeout(quiet);
    leave();
    shown.value = false;
  },
);
/* ---- Une page à deux colonnes (<Split>) : la largeur de sa liste et le bouton qui la replie sont ici ---- */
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

/* ---- Ce qu'il garde dans ce navigateur ---- */
const kept = keptBy(props.id);
/** Venu de cette page : le lui renvoyer effacerait ce qu'on y tape pendant ce temps */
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
/** Une fenêtre de Décroche qu'il a ouverte */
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
/** Il garde un texte pas encore enregistré */
const unsaved = ref(false);
useUnsaved(() => unsaved.value);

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
async function writeEmail(id: number, subject: string, body: string): Promise<void> {
  if (!props.code.permissions.includes('clients:write'))
    throw new Error(tr('Ajoute « clients:write » à permissions pour préparer un e-mail.'));
  const { blockedBy, role } = await api.get<LeadDetail>(`/leads/${id}`);
  if (blockedBy.length || role === 'ne_plus_contacter')
    throw new Error(tr('Ce client ne veut plus être contacté.'));
  placeDraft(id, { subject, body });
  void router.push({ path: `/clients/${id}`, query: { write: 'mail' } });
}

/* Ses fichiers : leur contenu ne passe pas par son code */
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
/** Ce qu'on a commencé d'écrire à ses clients, depuis leurs conversations */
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
 * Un e-mail part au nom de la personne : elle le confirme, sauf dans un module livré avec Décroche et resté tel quel, dont
 * on connaît le bouton « Envoyer ».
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
/** Un « Annuler » agit dans la page du module : il part avec elle */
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
    // Pour useUnsaved
    case 'ui.unsaved':
      return void (unsaved.value = input.on === true);
    // Pour kept
    case 'ui.keep': {
      const key = text(input.key, 80);
      known.set(key, JSON.stringify(input.value));
      return keep(props.id, key, input.value);
    }
    // Pour <Split>
    case 'ui.split':
      if (typeof input.width === 'number') columns.width.value = input.width;
      if (typeof input.on === 'boolean') split.on = input.on;
      if (typeof input.open === 'boolean') split.open = input.open;
      return;
    // Pour <Html>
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
      // Le serveur le fait enregistrer sous son nom, jamais ouvrir
      return Object.assign(document.createElement('a'), {
        href: fileUrl(input),
        download: '',
      }).click();
    case 'ui.viewFile':
      return void (viewing.value = { file: named(input), url: fileUrl(input) });
    // Pour <FileThumb>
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

/* ---- Ce qu'elle dit ------------------------------------------------------------------------------------------------------ */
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
      // La personne a pu changer de page pendant le chargement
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
  /* Le bord de 3px gardé dans le cadre (voir frame.css) ne décale pas ce qu'on lit */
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

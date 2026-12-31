<script setup lang="ts">
/**
 * Un client : tout ce qui s'est passé, ce qui est prévu, et de quoi appeler, écrire ou noter, au même endroit.
 * L'en-tête dit qui c'est et où on en est ; un clic sur son nom ouvre ses infos.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, toRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { tr, trServer } from '../../shared/i18n';
import { statusesOf } from '../../shared/statuses';
import type { LeadDetail } from '../../shared/types';
import { api } from '../api';
import Face from '../brand/Face.vue';
import Handset from '../brand/Handset.vue';
import EmptyState from '../components/EmptyState.vue';
import Icon from '../components/Icon.vue';
import { removeLead } from '../components/panel/actions';
import { useLeadContext } from '../components/panel/use-lead-context';
import RichTextEditor from '../components/ui/RichTextEditor.vue';
import RichTextView from '../components/ui/RichTextView.vue';
import UiMenu, { type MenuItem } from '../components/ui/UiMenu.vue';
import { copyText } from '../feedback';
import { leadName, leads, markViewed } from '../leads';
import ModuleSlot from '../modules/ModuleSlot.vue';
import { leadPages } from '../modules/registry';
import { setPageTitle } from '../router';
import { statusDot, statuses, statusLabel } from '../statuses';
import Ahead from './Ahead.vue';
import { placeOf } from './browse';
import { leaveCall, startCall, toNote } from './call';
import CallPanel from './CallPanel.vue';
import CallPill from './CallPill.vue';
import Composer from './Composer.vue';
import DetailsPanel from './DetailsPanel.vue';
import { forget, useGestures } from './gestures';
import { dueLeads } from './inbox';
import { display, nextAfter, rememberPlace, type Display } from './list';
import type { Written } from './mail';
import { phoneOf, phonesOf, ring } from './phones';
import PlanBar from './PlanBar.vue';
import RecordPage from './RecordPage.vue';
import { isOnCall, run, runStep } from './run';
import SalesPage from './SalesPage.vue';
import { shownTabs } from './tabs';
import ScriptPanel from './ScriptPanel.vue';
import Thread from './Thread.vue';
import { contactsText, factsOf } from './words';

const props = defineProps<{
  id: number;
  /** Une de ses pages, à la place de la conversation */
  page?: string | null;
}>();

const route = useRoute();
const router = useRouter();
const ctx = useLeadContext(toRef(props, 'id'), () => void router.push('/clients'));
const { lead, busy, loadError, gone } = ctx;
/** Ligne de la liste : de quoi afficher l'en-tête avant que la fiche arrive */
const summary = computed(
  () => lead.value ?? leads.value.find((item) => item.id === props.id) ?? null,
);
const name = computed(() => (summary.value ? leadName(summary.value) : ''));
const facts = computed(() =>
  summary.value
    ? [summary.value.contactName, factsOf(summary.value)].filter(Boolean).join(', ')
    : '',
);
watch([name, () => props.page], () => name.value && setPageTitle(name.value), { immediate: true });
markViewed(props.id);
rememberPlace(props.id);

const scriptOpen = ref(false);
const discussion = computed(() => `/clients/${props.id}/discussion`);
const notesPath = computed(() => `/clients/${props.id}/notes`);
const viewingNotes = computed(() => props.page === 'notes');
const viewingMail = computed(() => !props.page && route.query.tab === 'mail');
const mailPath = computed(() => ({ path: discussion.value, query: { tab: 'mail' } }));

/* ---- Où on en est --------------------------------------------------------------------------------------------------- */
const { toggleStatus } = useGestures();
const current = computed(() => (summary.value ? statusesOf(summary.value) : []));
const stages = computed<MenuItem[]>(() =>
  statuses.value.map(({ key }) => ({
    key,
    label: statusLabel(key),
    dot: statusDot(key),
    on: current.value.includes(key),
  })),
);
function pickStatus(status: string): void {
  if (summary.value) void toggleStatus(summary.value, status);
}

/* ---- Appeler, écrire, noter ----------------------------------------------------------------------------------------- */
const composer = ref<InstanceType<typeof Composer> | null>(null);
const blocked = computed(() => !!lead.value?.blockedBy.length);
const phones = computed(() => {
  if (lead.value) return phonesOf(lead.value);
  const first = summary.value && phoneOf(summary.value);
  return first ? [first] : [];
});
const phone = computed(() => phones.value[0] ?? null);
/** Plusieurs numéros : à qui est chacun, avant de composer */
const numbers = computed<MenuItem[]>(() =>
  phones.value.map(({ dial: key, label, name: whose, hint }) => ({
    key,
    label: whose ?? label,
    hint: whose ? label : hint,
  })),
);
const onCall = computed(() => isOnCall(props.id));
/** Un autre appel attend d'être noté */
const otherCall = computed(() => toNote.value.some((form) => form.leadId !== props.id));
function dial(number = phone.value): void {
  if (!summary.value || !number || blocked.value || onCall.value) return;
  ring(number);
  startCall(summary.value, number);
  if (props.page || viewingMail.value) void router.push(discussion.value);
}
async function write(kind?: Written): Promise<void> {
  if (!lead.value || blocked.value || !(await leaveCall(props.id))) return;
  if (!viewingMail.value) await router.push(mailPath.value);
  await nextTick();
  void composer.value?.write(kind);
}
async function note(): Promise<void> {
  if (!lead.value || !(await leaveCall(props.id))) return;
  if (!viewingNotes.value) await router.push(notesPath.value);
  await nextTick();
  void composer.value?.note();
}
defineExpose({ dial, write, note });
/** `?write=mail`, depuis la page d'un module : le message s'ouvre, prêt à relire */
watch(
  () => !!lead.value && route.query.write !== undefined,
  async (wanted) => {
    if (!wanted) return;
    await router.replace(mailPath.value);
    await write();
  },
  { immediate: true, flush: 'post' },
);

/* ---- La suite ------------------------------------------------------------------------------------------------------- */
const isDue = () => dueLeads.value.some(({ id }) => id === props.id);
const wasDue = isDue();
const mailed = ref(false);
const callsAtFirst = ref<number | null>(null);
watch(
  () => lead.value?.calls.length,
  (count) => (callsAtFirst.value ??= count ?? null),
  { immediate: true },
);
/** On vient de s'occuper de lui : la suite de la liste est à un clic */
const next = computed(() => {
  const called = (lead.value?.calls.length ?? 0) > (callsAtFirst.value ?? Infinity);
  if (!mailed.value && !called && !(wasDue && !isDue())) return null;
  // Le même que « Suivant », en haut
  const place = placeOf(props.id);
  return place?.leads[place.at + 1] ?? nextAfter(props.id);
});
/** On regarde quelqu'un d'autre au milieu d'une série d'appels : elle attend */
const paused = computed(() => {
  const step = runStep.value;
  if (!step || run.value!.steps.some(({ id }) => id === props.id)) return null;
  return leads.value.find(({ id }) => id === step.id) ?? null;
});
/** Rien ne s'ajoute pendant un appel : ce qu'on note mène déjà à la suite */
const onward = computed(() => (onCall.value ? null : (paused.value ?? next.value)));

/* ---- À savoir ------------------------------------------------------------------------------------------------------- */
const pinned = ref<string | null>(null);
const pinEditor = ref<InstanceType<typeof RichTextEditor> | null>(null);
async function editPin(): Promise<void> {
  pinned.value = lead.value?.notes ?? '';
  await nextTick();
  pinEditor.value?.focus();
}
async function savePin(): Promise<void> {
  const text = pinned.value?.trim();
  if (text === undefined) return;
  pinned.value = null;
  if (text === (lead.value?.notes ?? '')) return;
  const saved = await ctx.act('notes', () =>
    api.patch<LeadDetail>(`/leads/${props.id}`, { notes: text }),
  );
  // Refusé par le serveur : ce qui est écrit reste sous les yeux
  if (!saved) pinned.value = text;
}

/* ---- Le reste ------------------------------------------------------------------------------------------------------- */
const BACK: Record<Display, string> = {
  chats: tr('Revenir à la liste'),
  steps: tr('Revenir aux étapes'),
  table: tr('Revenir au tableau'),
};
const actions = computed<MenuItem[]>(() => [
  { key: 'details', label: tr('Ses infos'), icon: 'user', on: props.page === 'info' },
  { key: 'script', label: tr('Quoi lui dire'), icon: 'message', on: scriptOpen.value },
  ...(lead.value?.notes || pinned.value !== null
    ? []
    : [{ key: 'pin', label: tr('Garder une info en haut'), icon: 'pin' as const }]),
  ...(onCall.value || blocked.value
    ? []
    : [{ key: 'log', label: tr('Noter un appel déjà passé'), icon: 'phone' as const }]),
  { key: 'copy', label: tr('Copier ses coordonnées'), icon: 'copy' },
  { key: 'record', label: tr('Sa fiche'), icon: 'file', separated: true },
  ...leadPages.value.map(({ path, label, menuLabel, icon }) => ({
    key: path,
    label: menuLabel ?? label,
    icon,
  })),
  { key: 'sales', label: tr('Ses ventes'), icon: 'euro' },
  ...(summary.value?.role === 'ne_plus_contacter'
    ? []
    : [
        {
          key: 'forget',
          label: tr('Ne plus contacter'),
          icon: 'ban' as const,
          danger: true,
          separated: true,
        },
      ]),
  {
    key: 'remove',
    label: tr('Supprimer'),
    icon: 'trash',
    danger: true,
    separated: summary.value?.role === 'ne_plus_contacter',
  },
]);
async function pick(key: string): Promise<void> {
  if (!lead.value) return;
  if (key === 'details') await router.push(`/clients/${props.id}`);
  else if (key === 'script' || key === 'pin' || key === 'log') {
    if (key === 'pin') {
      if (!viewingNotes.value && (await router.push(notesPath.value))) return;
    } else if ((props.page || viewingMail.value) && (await router.push(discussion.value))) return;
    if (key === 'script') scriptOpen.value = !scriptOpen.value;
    else if (key === 'pin') await editPin();
    else startCall(lead.value);
  } else if (key === 'copy') void copyText(contactsText(lead.value), tr('Coordonnées copiées'));
  else if (key === 'forget') void forget(lead.value);
  else if (key === 'remove') void removeLead(ctx);
  else void router.push(`/clients/${props.id}/${key}`);
}

/* ---- Le fil reste en bas -------------------------------------------------------------------------------------------- */
const scroller = ref<HTMLElement | null>(null);
const flow = ref<HTMLElement | null>(null);
/** On lit plus haut : rien ne bouge. Sinon le dernier message reste visible quand la place change. */
let atBottom = true;
function toBottom(): void {
  if (scroller.value) scroller.value.scrollTop = scroller.value.scrollHeight;
}
function onScroll(): void {
  // Le dernier défilement arrive parfois quand la conversation est déjà fermée
  if (!scroller.value) return;
  const { scrollHeight, scrollTop, clientHeight } = scroller.value;
  atBottom = scrollHeight - scrollTop - clientHeight < 48;
}
const observer = new ResizeObserver(() => atBottom && toBottom());
watch([scroller, flow], (elements) => {
  observer.disconnect();
  for (const element of elements) if (element) observer.observe(element);
  atBottom = true;
  toBottom();
});
watch(
  () => (lead.value?.events.length ?? 0) + (lead.value?.calls.length ?? 0),
  () => {
    atBottom = true;
    void nextTick(toBottom);
  },
);
watch([viewingNotes, viewingMail], () => void nextTick(toBottom));
onMounted(toBottom);
onBeforeUnmount(() => observer.disconnect());
const modulePage = computed(
  () => leadPages.value.find(({ path }) => path === props.page)?.component,
);
const reading = computed(
  () => lead.value?.jobState === 'queued' || lead.value?.jobState === 'running',
);
</script>

<template>
  <nav v-if="!gone && (!loadError || lead)" class="sections" :aria-label="tr('Sections du client')">
    <RouterLink
      v-for="section in shownTabs"
      :key="section.key"
      class="btn ghost sm"
      :aria-current="(page ?? null) === section.page ? 'page' : undefined"
      :to="`/clients/${id}${section.path}`"
      >{{ section.label }}</RouterLink
    >
    <ModuleSlot v-if="lead" name="lead-nav" />
  </nav>

  <header v-if="!gone && (!loadError || lead) && (!page || page === 'info')" class="head">
    <RouterLink
      to="/clients"
      class="back"
      :class="{ always: display !== 'chats' }"
      :aria-label="BACK[display]"
      :title="BACK[display]"
      ><Icon name="chevronLeft" :size="22"
    /></RouterLink>
    <div class="who">
      <Face :src="summary?.photo ?? null" :name="name" :size="44" />
      <div class="names">
        <h1 class="ellipsis">{{ name || '…' }}</h1>
        <p class="ellipsis">{{ facts }}</p>
      </div>
    </div>
    <UiMenu
      v-if="summary"
      :items="stages"
      :heading="tr('Coche tout ce qui est vrai')"
      :aria-label="tr('Changer où on en est')"
      :disabled="busy !== null"
      align="end"
      @select="pickStatus"
    >
      <template #trigger="{ open, toggle }">
        <button
          type="button"
          class="stage tap"
          aria-haspopup="menu"
          :aria-expanded="open"
          :title="tr('Changer où on en est')"
          @click="toggle"
        >
          <span v-for="key in current" :key="key" class="one" :title="statusLabel(key)">
            <span
              class="status-dot"
              :style="{ background: statusDot(key) }"
              aria-hidden="true"
            ></span>
            <span class="ellipsis">{{ statusLabel(key) }}</span>
          </span>
          <Icon name="chevronDown" :size="15" />
        </button>
      </template>
    </UiMenu>
    <button
      v-if="phone && !blocked && !onCall"
      type="button"
      class="btn call"
      :aria-label="
        tr('Appeler {name} au {phone}', { name: phone.name ?? name, phone: phone.label })
      "
      :title="tr('Appeler {name}', { name: phone.name ?? name })"
      @click="dial()"
    >
      <Handset /><b v-if="phone.name" class="whose ellipsis">{{ phone.name }}</b
      ><span class="num">{{ phone.label }}</span>
    </button>
    <UiMenu
      v-if="phones.length > 1 && !blocked && !onCall"
      :items="numbers"
      :heading="tr('Appeler un autre numéro')"
      :aria-label="tr('Appeler un autre numéro')"
      icon="chevronDown"
      button-class="btn ghost icon"
      align="end"
      @select="(key) => dial(phones.find((item) => item.dial === key))"
    />
    <UiMenu
      :items="actions"
      :aria-label="tr('Autres actions')"
      :disabled="!lead"
      icon="more"
      button-class="btn ghost icon"
      align="end"
      @select="pick"
    />
  </header>

  <!-- Ce qui est prévu ne dépend pas de la vue ouverte : un e-mail à écrire se voit aussi dans l'historique -->
  <PlanBar v-if="lead && !gone && (!page || page === 'info')" @write="write" />

  <EmptyState
    v-if="gone"
    class="missing"
    :title="tr('Ce client n’est plus là')"
    :text="tr('Il a été supprimé, ou quelqu’un d’autre le suit.')"
  >
    <RouterLink to="/clients" class="btn">{{ tr('Revenir aux clients') }}</RouterLink>
  </EmptyState>
  <EmptyState
    v-else-if="loadError && !lead"
    class="missing"
    :title="tr('Je n’arrive pas à ouvrir ce client')"
    :text="loadError"
  >
    <button type="button" class="btn" @click="ctx.reload">{{ tr('Réessayer') }}</button>
  </EmptyState>

  <template v-else-if="page && !viewingNotes && lead">
    <RecordPage v-if="page === 'record'" />
    <DetailsPanel v-else-if="page === 'info'" />
    <component :is="modulePage" v-else-if="modulePage" />
    <SalesPage v-else />
  </template>
  <div v-else-if="page && !viewingNotes" class="scroll" aria-busy="true"></div>

  <div v-else class="conversation">
    <div class="body">
      <div class="talk">
        <nav v-if="!viewingNotes" class="discussion-views" :aria-label="tr('Discussion')">
          <RouterLink
            class="chip sm"
            :to="discussion"
            :aria-current="!viewingMail ? 'page' : undefined"
          >
            {{ tr('Historique') }}
          </RouterLink>
          <RouterLink
            class="chip sm"
            :to="mailPath"
            :aria-current="viewingMail ? 'page' : undefined"
          >
            {{ tr('E-mails') }}
          </RouterLink>
        </nav>
        <div v-if="viewingNotes && pinned !== null" class="pin editing">
          <RichTextEditor
            ref="pinEditor"
            v-model="pinned"
            :rows="2"
            :maxlength="5000"
            :label="tr('À savoir sur lui')"
            :placeholder="tr('Ce qu’il faut savoir avant de l’appeler')"
            @blur="savePin"
          />
        </div>
        <button v-else-if="viewingNotes && lead?.notes" type="button" class="pin" @click="editPin">
          <Icon name="pin" :size="16" />
          <RichTextView :value="lead.notes" />
        </button>
        <p v-if="!viewingNotes && !viewingMail && reading" class="pin" role="status">
          <Icon name="globe" :size="16" />
          <span>{{
            lead?.jobStep
              ? tr('Je lis son site : {step}', { step: trServer(lead.jobStep) })
              : tr('Je lis son site…')
          }}</span>
        </p>

        <div ref="scroller" class="scroll" @scroll.passive="onScroll">
          <div ref="flow" class="flow">
            <template v-if="lead">
              <Thread
                :key="viewingNotes ? 'notes' : viewingMail ? 'mail' : 'history'"
                :view="viewingNotes ? 'notes' : viewingMail ? 'mail' : 'history'"
              />
              <Ahead
                v-if="!viewingNotes"
                :key="String(viewingMail)"
                :email="viewingMail"
                @write="write"
              />
            </template>
            <div v-else class="waiting" aria-busy="true">
              <span class="skeleton" style="width: 46%; height: 58px"></span>
              <span class="skeleton mine" style="width: 62%; height: 96px"></span>
              <span class="skeleton" style="width: 38%; height: 44px"></span>
            </div>
          </div>
        </div>

        <CallPill v-if="otherCall && !viewingNotes && !viewingMail" :except="id" class="after" />
        <RouterLink
          v-else-if="onward && !viewingNotes && !viewingMail"
          :to="`/clients/${onward.id}/discussion`"
          class="after go-on"
        >
          <Face :src="onward.photo" :name="leadName(onward)" :size="32" />
          <span class="ellipsis">{{
            paused
              ? tr('Reprendre les appels avec {name}', { name: leadName(onward) })
              : tr('Au suivant : {name}', { name: leadName(onward) })
          }}</span>
        </RouterLink>

        <template v-if="lead">
          <CallPanel v-if="onCall" :script="scriptOpen" @update:script="scriptOpen = $event" />
          <Composer
            v-else-if="viewingNotes || (viewingMail && !blocked)"
            :key="viewingNotes ? 'note' : 'mail'"
            ref="composer"
            :mode="viewingNotes ? 'note' : 'mail'"
            @done="mailed = $event === 'mail' || mailed"
          />
        </template>
      </div>

      <ScriptPanel v-if="lead && scriptOpen" @close="scriptOpen = false" />
    </div>
  </div>
</template>

<style scoped>
.discussion-views {
  display: flex;
  flex: none;
  gap: var(--s2);
  padding: 8px 16px;
  border-bottom: 1px solid var(--line);
}

.sections {
  display: flex;
  flex: none;
  gap: 4px;
  flex-wrap: wrap;
  padding: 5px 12px;
  border-bottom: 1px solid var(--line);
}
.sections [aria-current='page'] {
  background: var(--sunken);
  font-weight: 650;
}

.conversation,
.talk {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

/* L'ombre de l'appel en cours ne déborde pas sur la liste */
.talk {
  overflow: clip;
}

.missing {
  margin: auto;
}

.head {
  display: flex;
  flex: none;
  align-items: center;
  gap: 12px;
  min-height: var(--head-h);
  padding: 13px 20px 13px 16px;
  border-bottom: 1px solid var(--line);
}

.back {
  display: none;
  flex: none;
  place-items: center;
  width: 40px;
  height: 44px;
  border-radius: 13px;
}

.back.always {
  display: grid;
  margin: 0 -6px 0 -8px;
}

.back:hover {
  background: var(--sunken);
}

.who {
  position: relative;
  display: flex;
  flex: 1;
  align-items: center;
  gap: 12px;
  min-width: 0;
  padding: 0 14px 0 0;
  border-radius: 26px;
}

.names {
  min-width: 0;
}

.names h1 {
  font-size: 18px;
  font-weight: 650;
  line-height: 1.3;
  letter-spacing: -0.015em;
}

.names p {
  color: var(--muted);
  font-size: var(--fs-14);
}

.stage {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 14px;
  max-width: min(420px, 34vw);
  height: 36px;
  padding: 0 12px 0 14px;
  border: 0;
  border-radius: 18px;
  background: none;
  color: inherit;
  font: inherit;
  font-weight: 550;
  cursor: pointer;
}

.one {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

/* Le principal se lit toujours en entier */
.one:first-child {
  flex: none;
}

.stage:is(:hover, [aria-expanded='true']) {
  background: var(--sunken);
}

.stage svg {
  flex: none;
  color: var(--muted);
}

.body {
  container-type: inline-size;
  position: relative;
  display: flex;
  flex: 1;
  min-height: 0;
}

.pin {
  display: flex;
  flex: none;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  padding: 10px 24px;
  border: 0;
  border-bottom: 1px solid var(--line);
  background: none;
  color: var(--text-2);
  font: inherit;
  text-align: left;
}

button.pin {
  cursor: text;
}

button.pin:hover {
  background: var(--sunken);
}

.pin > svg {
  flex: none;
  margin-top: 4px;
  color: var(--muted);
}

/* Trois lignes au plus : le reste se lit en cliquant */
.pin > :deep(.rich-text) {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.pin.editing {
  padding: 10px 20px;
}

.flow {
  display: flex;
  flex-direction: column;
  min-height: 100%;
}

/* Une conversation courte se pose en bas, près de ce qu'on écrit */
.flow > :deep(:first-child) {
  margin-top: auto;
}

.waiting {
  display: grid;
  gap: 14px;
}

.waiting .skeleton {
  border-radius: var(--r-bubble);
}

.waiting .mine {
  justify-self: end;
}

.after {
  flex: none;
  align-self: center;
  max-width: calc(100% - 40px);
  margin: 0 20px 12px;
  animation: after 0.45s 0.3s var(--ease) both;
}

.go-on {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  padding: 6px 20px 6px 7px;
  border-radius: 24px;
  background: var(--primary);
  color: var(--on-primary);
  font-weight: 550;
}

.go-on:hover {
  background: var(--primary-hover);
}

@keyframes after {
  from {
    opacity: 0;
    transform: translateY(16px);
  }
}

@media (max-width: 1240px) {
  .btn.call {
    flex: none;
    width: 52px;
    padding: 0;
  }

  .btn.call .num,
  .btn.call .whose {
    display: none;
  }
}

@media (max-width: 860px) {
  .back,
  .back.always {
    display: grid;
    margin: 0;
  }

  .head {
    position: relative;
    gap: 4px;
    min-height: 74px;
    padding: 8px 8px 8px 4px;
  }

  .who {
    align-self: stretch;
    align-items: flex-start;
    padding-right: 4px;
  }

  .who :deep(.face) {
    margin-top: 6px;
  }

  .names p {
    display: none;
  }

  .names h1 {
    margin-top: 5px;
    font-size: 17px;
  }

  /* Sous son nom : il reste la place d'appeler */
  .stage {
    position: absolute;
    bottom: 6px;
    left: 96px;
    max-width: calc(100% - 210px);
    height: 32px;
    padding: 0 8px;
    font-size: var(--fs-14);
  }

  .pin {
    padding: 10px 16px;
  }

  .after {
    margin: 0 10px 10px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .after {
    animation: none;
  }
}
</style>

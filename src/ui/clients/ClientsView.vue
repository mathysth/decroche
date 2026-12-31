<script setup lang="ts">
/**
 * Clients : la liste à gauche, la conversation à droite ; ou les étapes et le tableau en pleine largeur. Une
 * seule page montée d'un client à l'autre : la recherche, le défilement et l'appel en cours restent en place.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { tr } from '../../shared/i18n';
import type { LeadSummary } from '../../shared/types';
import { errorMessage } from '../api';
import { toast } from '../feedback';
import SplitView from '../layout/SplitView.vue';
import { loadViews, viewsLoaded } from '../lead-views';
import { leadsLoaded } from '../leads';
import { leadPages, loadModuleFilters } from '../modules/registry';
import { isAdmin, loadAccountOptions } from '../session';
import { statuses } from '../statuses';
import { PHONE_QUERY, useMediaQuery } from '../viewport';
import AddClientDialog from './AddClientDialog.vue';
import type { Order } from './ask';
import BoardView from './BoardView.vue';
import { firstInOrder, follow, listKey, placeOf, resumable } from './browse';
import BrowseBar from './BrowseBar.vue';
import BulkBar from './BulkBar.vue';
import { startCall, toNote } from './call';
import ClientList from './ClientList.vue';
import Conversation from './Conversation.vue';
import { plan, useGestures } from './gestures';
import { due } from './inbox';
import { isShortcut } from './keys';
import {
  applyQuery,
  display,
  flat,
  listTitle,
  openFirstList,
  query,
  tab,
  toCall,
  viewId,
} from './list';
import ListHead from './ListHead.vue';
import { isWriting } from './mail';
import { phoneOf, ring, type Phone } from './phones';
import RestPane from './RestPane.vue';
import { isOnCall, jumpTo, runDone, runStep, skip, startRun } from './run';
import RunEnd from './RunEnd.vue';
import { clearSelection, selecting, toggleSelected } from './selection';
import { approveEmails } from './several';
import TableView from './TableView.vue';

const route = useRoute();
const router = useRouter();
const phone = useMediaQuery(PHONE_QUERY);

const id = computed(() => Number(route.params.id) || null);
const page = computed(() => {
  const section = route.params.page;
  if (section === 'discussion' || (!section && route.query.write !== undefined)) return null;
  if (section === 'record' || section === 'sales' || section === 'notes') return section;
  const own = leadPages.value.find(({ path }) => path === section);
  if (own) return own.path;
  return 'info';
});
const opened = computed(() => !!id.value || runDone.value);
/** Les étapes et le tableau ont toute la largeur, y compris sur téléphone. */
const spread = computed(() => display.value !== 'chats');

const openClient = (next: number, replace = false) =>
  router[replace ? 'replace' : 'push'](`/clients/${next}`);

const openDiscussion = (next: number, replace = false) =>
  router[replace ? 'replace' : 'push'](`/clients/${next}/discussion`);

/* ---- Ce que demande l'adresse, puis la première conversation ---------------------------------------------------------- */
const ready = ref(viewsLoaded.value);
if (ready.value) openFirstList();
onMounted(async () => {
  try {
    await Promise.all([
      loadViews(),
      loadModuleFilters(),
      ...(isAdmin.value ? [loadAccountOptions()] : []),
    ]);
  } catch (error) {
    toast(errorMessage(error), 'danger');
  }
  openFirstList();
  ready.value = true;
});

/** Une liste à côté d'une conversation : celle-ci n'est jamais vide */
const beside = computed(() => !phone.value && !spread.value);
/** Le premier de la liste ; en arrivant, celui qu'on était en train d'appeler passe avant */
function openFirst(resume = false): void {
  const calling = resume ? (runStep.value?.id ?? toNote.value[0]?.leadId) : undefined;
  const first = flat.value[0]?.id;
  if (calling) void openDiscussion(calling, true);
  else if (first) void openClient(first, true);
  else if (id.value) void router.replace('/clients');
}
async function settle(): Promise<void> {
  if (!ready.value || !leadsLoaded.value || !statuses.value.length || id.value) return;
  if (Object.keys(route.query).length) {
    const wantsRun = route.query.run !== undefined;
    applyQuery(route.query);
    // Dans « À faire », on n'enchaîne que ceux qui attendent un appel
    const list = tab.value === 'todo' && !query.value ? due.value.call : toCall.value;
    if (!wantsRun || !(await begin(list, listTitle.value, { replace: true })))
      await router.replace('/clients');
  } else if (beside.value && !runDone.value) openFirst(true);
}
watch(
  [ready, leadsLoaded, () => statuses.value.length, () => route.fullPath, beside, runDone],
  () => void settle(),
  { immediate: true },
);

/** Une autre liste : son premier client s'ouvre, sauf si celui qu'on regarde y est aussi ou si on est en train d'écrire */
watch([tab, viewId], () => {
  if (!beside.value || !ready.value || !leadsLoaded.value || Object.keys(route.query).length)
    return;
  const current = id.value;
  if (current) {
    const busy = (page.value && page.value !== 'info') || isOnCall(current) || isWriting(current);
    if (busy || runStep.value || flat.value.some((lead) => lead.id === current)) return;
  }
  openFirst();
});

/* ---- Appeler ------------------------------------------------------------------------------------------------------------ */
/** Ouvre l'appel avec lui. Un autre appel à noter reste ouvert : on y revient d'un geste. */
async function take(lead: LeadSummary, number: Phone | null = null): Promise<void> {
  startCall(lead, number);
  await openDiscussion(lead.id);
}
function dial(lead: LeadSummary): void {
  const number = phoneOf(lead);
  if (!number) return;
  ring(number);
  void take(lead, number);
}
/** Enchaîner les appels d'une liste, ou de ceux qu'on a choisis un par un. Faux : personne à appeler. */
async function begin(
  list: readonly LeadSummary[],
  title: string,
  { replace = false, chosen = false } = {},
): Promise<boolean> {
  const next = startRun(list, title, chosen);
  if (next) await openDiscussion(next, replace);
  return !!next;
}
const beginChosen = (list: LeadSummary[], title: string) => begin(list, title, { chosen: true });
/** On ouvre un autre client de la série : c'est son tour */
watch(id, (next) => {
  if (next && !runDone.value) jumpTo(next);
});

/* ---- D'une fiche à l'autre, sans revenir à la liste ----------------------------------------------------------------------- */
const place = computed(() => placeOf(id.value));
/** Vrai dès qu'on a vu la page sans client ouvert : le prochain s'ouvre depuis la liste */
let fromList = false;
watch(
  [id, listKey, ready, leadsLoaded],
  ([next]) => {
    if (!next) fromList = true;
    else if (ready.value && leadsLoaded.value) {
      follow(next, fromList);
      fromList = false;
    }
  },
  { immediate: true },
);
/** Un autre client, à la même page (sa fiche, ses ventes, ses notes…). Le retour du navigateur mène toujours à la liste. */
async function go(next: number): Promise<void> {
  const from = place.value;
  const current = id.value;
  const section = route.params.page ? `/${String(route.params.page)}` : '';
  const { write: _write, ...kept } = route.query;
  const failure = await router.replace({ path: `/clients/${next}${section}`, query: kept });
  // Au suivant pendant une série d'appels : on l'a passé
  if (!failure && from?.calling && current && from.leads[from.at + 1]?.id === next) skip(current);
}
function browse(): void {
  const next = resumable.value?.leads[resumable.value.at] ?? firstInOrder.value;
  if (next) void openClient(next.id);
}

/* ---- « Rappeler Alma lundi à 10 h », tapé dans la recherche --------------------------------------------------------------- */
const { setStep } = useGestures();
async function carryOut(order: Order): Promise<void> {
  query.value = '';
  const { lead } = order;
  if (order.kind === 'step') {
    const result = await setStep(lead, order.step);
    if (result === 'call') return take(lead);
    if (result === 'same') return;
  } else if (!(await plan(lead, order.kind, order.at.toISOString()))) return;
  if (beside.value) await openClient(lead.id);
}

/* ---- Clavier ------------------------------------------------------------------------------------------------------------- */
const list = ref<InstanceType<typeof ClientList> | null>(null);
const head = ref<InstanceType<typeof ListHead> | null>(null);
const conversation = ref<InstanceType<typeof Conversation> | null>(null);
function move(by: 1 | -1): void {
  const at = flat.value.findIndex((lead) => lead.id === id.value);
  const next = flat.value[at < 0 ? 0 : at + by];
  if (next) void openClient(next.id, true);
}
/** J et K suivent la barre du haut ; sans elle, la liste */
function step(by: 1 | -1): void {
  if (!place.value) return move(by);
  const next = place.value.leads[place.value.at + by];
  if (next) void go(next.id);
}
/** Les flèches descendent la liste quand on est dessus ; ailleurs, elles font défiler la conversation */
const onList = ({ target }: Event) => target instanceof Element && !!target.closest('.side');
function onKey(event: KeyboardEvent): void {
  if (!isShortcut(event)) return;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  const talking = !!id.value && isOnCall(id.value);
  if (key === '/') (spread.value && !opened.value ? head.value : list.value)?.focusSearch();
  else if (key === 'Escape' && spread.value && opened.value && !selecting.value)
    void router.push('/clients');
  else if (!id.value) return;
  else if (key === 'j') step(1);
  else if (key === 'k') step(-1);
  else if (key === 'ArrowDown' && onList(event)) move(1);
  else if (key === 'ArrowUp' && onList(event)) move(-1);
  else if (key === 'x') toggleSelected(id.value);
  else if ((page.value && page.value !== 'info') || talking) return;
  else if (key === 'c') conversation.value?.dial();
  else if (key === 'e') void conversation.value?.write();
  else if (key === 'n') void conversation.value?.note();
  else return;
  event.preventDefault();
}
onMounted(() => window.addEventListener('keydown', onKey));
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey);
  clearSelection();
});

const adding = ref(false);
</script>

<template>
  <!-- Caché, pas retiré : on revient au même endroit des étapes ou du tableau -->
  <div v-if="spread" v-show="!opened" class="spread">
    <ListHead
      ref="head"
      wide
      @add="adding = true"
      @first="flat[0] && openClient(flat[0].id)"
      @order="carryOut"
      @run="begin"
      @browse="browse"
      @resume="runStep && openDiscussion(runStep.id)"
    />
    <BoardView v-if="display === 'steps'" @open="openClient" @call="dial" @log="take" />
    <TableView v-else @open="openClient" @call="dial" />
    <BulkBar v-if="selecting" wide @run="beginChosen" />
  </div>
  <SplitView v-if="!spread || opened" :open="opened" :label="tr('Clients')">
    <template #side>
      <ClientList
        ref="list"
        :current="id"
        @open="openClient"
        @call="dial"
        @order="carryOut"
        @run="begin"
        @browse="browse"
        @chosen="beginChosen"
        @resume="runStep && openDiscussion(runStep.id)"
        @approve="approveEmails"
        @add="adding = true"
      />
    </template>
    <BrowseBar v-if="place" :place="place" @go="go" />
    <Conversation v-if="id" :id="id" ref="conversation" :key="id" :page="page" />
    <RunEnd v-else-if="runDone" @again="(leads) => begin(leads, listTitle)" />
    <RestPane v-else />
  </SplitView>
  <AddClientDialog v-if="adding" @close="adding = false" />
</template>

<style scoped>
.spread {
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
</style>

<script setup lang="ts">
/** Reçus, envoyés, pas envoyés : les messages à gauche, celui qu'on lit à droite. Sur téléphone, l'un puis l'autre. */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import {
  EmptyState,
  Icon,
  LoadState,
  Spinner,
  SplitView,
  UiSegmented,
  UiSelect,
} from '../../../sdk/components';
import {
  api,
  errorMessage,
  isAdmin,
  leadName,
  leads,
  PHONE_QUERY,
  tr,
  useLoad,
  useMediaQuery,
  type LeadSummary,
} from '../../../sdk/ui';

import type { MailLine, MailPage } from '../shared/inbox';
import { threadsOf } from '../shared/threads';
import { API, nameOf, NEW_MAIL, recipientsOf, ROOT, subjectOf, viewPath, type View } from './mail';
import MailPane from './MailPane.vue';
import MailRow from './MailRow.vue';
import NewMail from './NewMail.vue';
import { openedNote } from './opened';
import { useUnsent } from './unsent';

interface Mailbox {
  id: number;
  address: string;
  addresses: { id: number; address: string; displayName: string; preferred: boolean }[];
}

/** `writing` : on écrit un nouvel e-mail, à droite */
defineProps<{ writing?: boolean }>();
const route = useRoute();
const router = useRouter();
const phone = useMediaQuery(PHONE_QUERY);
const {
  data: boxes,
  error: boxesError,
  load: loadBoxes,
} = useLoad(() => api.get<Mailbox[]>(`${API}/mailboxes`));
const box = computed(
  () => boxes.value?.find(({ id }) => id === Number(route.params.box)) ?? boxes.value?.[0] ?? null,
);
const view = computed<View>(() => (route.params.view || 'inbox') as View);
const folder = computed(() => (view.value === 'sent' ? 'sent' : 'inbox'));
const uid = computed(() => Number(route.params.uid) || null);

const typed = ref('');
const search = ref('');
const unreadOnly = ref(false);
/** Envoyés : tous, ouverts, pas encore ouverts */
const opened = ref<'' | 'yes' | 'no'>('');
const OPENED = [
  { value: '', label: tr('Tous') },
  { value: 'yes', label: tr('Ouverts') },
  { value: 'no', label: tr('Pas ouverts') },
] as const;
const lines = ref<MailLine[]>([]);
const unread = ref(0);
const more = ref(false);
const loading = ref(false);
const error = ref<string | null>(null);
/** Une réponse partie avant un changement de recherche arrive trop tard */
let turn = 0;

const pathOf = (before?: number): string => {
  const query = new URLSearchParams();
  if (search.value) query.set('search', search.value);
  if (view.value === 'sent') {
    query.set('folder', 'sent');
    if (opened.value) query.set('opened', opened.value);
  } else if (unreadOnly.value) query.set('unread', '1');
  if (before) query.set('before', String(before));
  return `${API}/${box.value!.id}/messages?${query}`;
};

/** `next` : les plus anciens, à la suite. `quiet` : relu tout seul, sans rien montrer si la connexion manque. */
async function read({ next = false, quiet = false } = {}): Promise<void> {
  if (!box.value || view.value === 'unsent') return;
  const mine = ++turn;
  const last = lines.value.at(-1)?.uid;
  if (!quiet) loading.value = true;
  try {
    const page = await api.get<MailPage>(pathOf(next ? last : undefined));
    if (mine !== turn) return;
    const oldest = page.lines.at(-1)?.uid ?? 0;
    if (next) lines.value = [...lines.value, ...page.lines];
    // Relu : le début change, la suite déjà chargée reste
    else if (quiet && page.more && last && last < oldest)
      lines.value = [...page.lines, ...lines.value.filter((line) => line.uid < oldest)];
    else lines.value = page.lines;
    if (!quiet || !last || last >= oldest) more.value = page.more;
    if (view.value === 'inbox') unread.value = page.unread;
    error.value = null;
  } catch (e) {
    if (mine === turn && !quiet) error.value = errorMessage(e);
  } finally {
    if (mine === turn) loading.value = false;
  }
}
function restart(): void {
  // Ce qui était en route pour l'autre dossier ne doit plus arriver ici
  turn += 1;
  loading.value = false;
  lines.value = [];
  more.value = false;
  error.value = null;
  void read();
}
watch(() => [box.value?.id, view.value], restart);

const unsent = useUnsent(boxes);
watch(
  () => boxes.value && view.value,
  (shown) => {
    if (shown) void unsent.load();
  },
);
const views = computed(() => [
  { value: 'inbox' as const, label: tr('Reçus') },
  { value: 'sent' as const, label: tr('Envoyés') },
  { value: 'unsent' as const, label: tr('Pas envoyés'), count: unsent.count.value || null },
]);
function show(next: View): void {
  const path = viewPath(next);
  void router.push(next !== 'unsent' && box.value ? `${path}/${box.value.id}` : path);
}
watch([search, unreadOnly, opened], restart);

let typing = 0;
watch(typed, (text) => {
  window.clearTimeout(typing);
  typing = window.setTimeout(() => (search.value = text.trim()), 400);
});
function searchNow(): void {
  window.clearTimeout(typing);
  search.value = typed.value.trim();
}

/** Les nouveaux messages arrivent pendant qu'on regarde la page */
const EVERY = 60_000;
const refresh = () => {
  if (document.hidden) return;
  if (view.value === 'unsent') void unsent.load();
  else if (!loading.value) void read({ quiet: true });
};
let timer = 0;
onMounted(() => {
  timer = window.setInterval(refresh, EVERY);
  document.addEventListener('visibilitychange', refresh);
});
onBeforeUnmount(() => {
  window.clearInterval(timer);
  window.clearTimeout(typing);
  window.clearTimeout(copied);
  document.removeEventListener('visibilitychange', refresh);
});

const byId = computed(() => new Map(leads.value.map((lead) => [lead.id, lead])));
const clientOf = ({ leadId }: MailLine): LeadSummary | null =>
  (leadId && byId.value.get(leadId)) || null;
/**
 * Une ligne par fil reçu, à la place de son dernier message. Les envoyés et les résultats d'une recherche restent un par
 * un : on y cherche un message précis.
 */
const threads = computed<MailLine[][]>(() => {
  if (view.value === 'sent' || search.value) return lines.value.map((line) => [line]);
  const found = new Map<number, MailLine[]>();
  threadsOf(lines.value).forEach((thread, index) => {
    const line = lines.value[index]!;
    const known = found.get(thread);
    if (known) known.push(line);
    else found.set(thread, [line]);
  });
  return [...found.values()];
});
const latest = computed(
  () =>
    threads.value.find((thread) => thread.some((line) => line.uid === uid.value))?.[0]?.uid ??
    uid.value ??
    0,
);
/** Ce que dit une ligne, reçue ou envoyée */
function rowOf(thread: MailLine[]) {
  const line = thread[0]!;
  const client = clientOf(line);
  const sent = view.value === 'sent';
  // À plusieurs, le nom d'un seul client tromperait
  const named = client && (!sent || line.to.length < 2) ? leadName(client) : null;
  return {
    to: `${viewPath(view.value)}/${box.value!.id}/${line.uid}`,
    name: named ?? (sent ? recipientsOf(line) : nameOf(line.from)),
    photo: client?.photo,
    subject: subjectOf(line.subject),
    at: line.at,
    current: thread.some((item) => item.uid === uid.value),
    count: thread.length,
    hasFiles: thread.some((item) => item.hasFiles),
    unread: !sent && thread.some((item) => !item.seen),
    answered: !sent && line.answered,
    ...(sent ? openedNote(line) : {}),
  };
}
const listLabel = computed(() => views.value.find(({ value }) => value === view.value)!.label);

/** Rattaché à un client, ou détaché : la liste le sait sans se relire */
function setClient(id: number, address: string | null, leadId: number | null): void {
  for (const line of lines.value)
    if (line.uid === id || (address && line.from.address === address)) line.leadId = leadId;
}
/** Parti : on le retrouve dans « Envoyés », où sa copie se range juste après */
let copied = 0;
async function onSent(): Promise<void> {
  await router.push(viewPath('sent'));
  copied = window.setTimeout(() => void read({ quiet: true }), 2500);
}

function setSeen(id: number, seen: boolean): void {
  const line = lines.value.find((item) => item.uid === id);
  if (!line || line.seen === seen) return;
  line.seen = seen;
  unread.value = Math.max(0, unread.value + (seen ? -1 : 1));
}
function setAnswered(id: number): void {
  const line = lines.value.find((item) => item.uid === id);
  if (line) line.answered = true;
}
</script>

<template>
  <SplitView :open="writing || !!uid" :label="listLabel">
    <template #side>
      <header>
        <div class="title">
          <component :is="phone ? 'h1' : 'h2'">{{ tr('E-mails') }}</component>
          <RouterLink v-if="box" class="btn sm write" :to="NEW_MAIL"
            ><Icon name="edit" :size="16" />{{ tr('Écrire') }}</RouterLink
          >
          <button
            v-if="box"
            type="button"
            class="btn ghost icon"
            :disabled="loading"
            :aria-label="tr('Relever les messages')"
            :title="tr('Relever les messages')"
            @click="view === 'unsent' ? unsent.load() : read()"
          >
            <Spinner v-if="loading && lines.length" :size="18" /><Icon
              v-else
              name="refresh"
              :size="18"
            />
          </button>
        </div>
        <UiSegmented
          v-if="box"
          class="views"
          :model-value="view"
          :options="views"
          :label="tr('E-mails affichés')"
          @update:model-value="show"
        />
        <template v-if="box && view !== 'unsent'">
          <UiSelect
            v-if="boxes!.length > 1"
            :model-value="box.id"
            :options="boxes!.map(({ id, address }) => ({ value: id, label: address }))"
            :aria-label="tr('Boîte affichée')"
            @update:model-value="(id) => router.push(`${viewPath(view)}/${id}`)"
          />
          <form class="seek" role="search" @submit.prevent="searchNow">
            <Icon name="search" :size="18" />
            <input
              v-model="typed"
              type="text"
              enterkeyhint="search"
              autocomplete="off"
              :aria-label="tr('Chercher un message')"
              :placeholder="tr('Chercher un message')"
            />
            <button
              v-if="typed"
              type="button"
              class="btn ghost icon sm"
              :aria-label="tr('Effacer la recherche')"
              @click="((typed = ''), searchNow())"
            >
              <Icon name="x" :size="17" />
            </button>
          </form>
          <div v-if="view === 'inbox'" class="chips line" role="group" :aria-label="tr('Filtrer')">
            <button
              type="button"
              class="chip sm"
              :aria-pressed="!unreadOnly"
              @click="unreadOnly = false"
            >
              {{ tr('Tous') }}
            </button>
            <button
              type="button"
              class="chip sm"
              :aria-pressed="unreadOnly"
              @click="unreadOnly = true"
            >
              {{ tr('Non lus') }}<span v-if="unread" class="count">{{ unread }}</span>
            </button>
          </div>
          <div v-else class="chips line" role="group" :aria-label="tr('Filtrer')">
            <button
              v-for="{ value, label } in OPENED"
              :key="value"
              type="button"
              class="chip sm"
              :aria-pressed="opened === value"
              @click="opened = value"
            >
              {{ label }}
            </button>
          </div>
        </template>
      </header>
      <nav class="scroll" :aria-label="listLabel">
        <LoadState v-if="!boxes" :ready="false" :error="boxesError" @retry="loadBoxes" />
        <p v-else-if="!box" class="none muted">
          {{ tr('Aucune boîte à toi n’est connectée.') }}
        </p>
        <template v-else-if="view === 'unsent'">
          <LoadState
            v-if="!unsent.ready.value"
            :ready="false"
            :error="unsent.error.value"
            @retry="unsent.load"
          />
          <p v-else-if="!unsent.count.value" class="none muted">
            {{ tr('Rien en attente : tout ce que tu as écrit est parti.') }}
          </p>
          <section v-for="group in unsent.groups.value" v-else :key="group.title">
            <h3>{{ group.title }}</h3>
            <ul class="list-plain">
              <MailRow
                v-for="line in group.lines"
                :key="line.key"
                :to="line.to"
                :name="line.name"
                :photo="line.photo"
                :subject="line.subject"
                :note="line.note"
                :tone="line.failed ? 'failed' : null"
              />
            </ul>
          </section>
        </template>
        <LoadState
          v-else-if="!lines.length && (loading || error)"
          :ready="false"
          :error="error"
          @retry="read()"
        />
        <p v-else-if="!lines.length" class="none muted">
          {{
            search
              ? tr('Aucun message ne correspond.')
              : view === 'sent' && opened
                ? opened === 'yes'
                  ? tr('Aucun e-mail ouvert pour l’instant.')
                  : tr('Tous tes e-mails suivis ont été ouverts.')
                : view === 'sent'
                  ? tr('Tu n’as rien envoyé de cette boîte.')
                  : unreadOnly
                    ? tr('Tu as tout lu.')
                    : tr('Aucun message pour l’instant.')
          }}
        </p>
        <template v-else>
          <p v-if="error" class="notice danger" role="alert">{{ error }}</p>
          <ul class="list-plain">
            <MailRow v-for="thread in threads" :key="thread[0]!.uid" v-bind="rowOf(thread)" />
          </ul>
          <button
            v-if="more"
            type="button"
            class="btn ghost older"
            :disabled="loading"
            @click="read({ next: true })"
          >
            {{ tr('Voir les plus anciens') }}
          </button>
        </template>
      </nav>
    </template>

    <NewMail
      v-if="writing && box"
      :addresses="boxes!.flatMap(({ addresses }) => addresses)"
      @sent="onSent"
    />
    <MailPane
      v-else-if="box && uid"
      :key="`${folder}:${box.id}:${uid}`"
      :folder="folder"
      :box-id="box.id"
      :uid="uid"
      :addresses="box.addresses"
      :latest="latest"
      @seen="setSeen"
      @answered="setAnswered(uid!)"
      @attached="(address, leadId) => setClient(uid!, address, leadId)"
      @left="router.push(viewPath(view))"
    />
    <EmptyState
      v-else-if="boxes && !box"
      :title="tr('Connecte ta boîte mail')"
      :text="tr('Tes e-mails restent chez ton hébergeur. Toi seul peux les lire ici.')"
    >
      <RouterLink v-if="isAdmin" class="btn primary" to="/settings/mailboxes/new">{{
        tr('Ajouter une boîte')
      }}</RouterLink>
    </EmptyState>
    <EmptyState
      v-else-if="box"
      :title="tr('Choisis un message')"
      :text="tr('Toi seul vois cette page. Tes e-mails restent dans ta boîte, rien n’est copié.')"
    />
  </SplitView>
</template>

<style scoped>
header {
  display: grid;
  flex: none;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  padding: 16px 16px 12px;
}

.title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 40px;
}

.write {
  margin-left: auto;
}

.title :is(h1, h2) {
  font-size: 22px;
  line-height: 1.25;
  letter-spacing: -0.025em;
}

.seek {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 44px;
  padding: 0 4px 0 14px;
  border-radius: 14px;
  background: var(--sunken);
  color: var(--muted);
}

.seek:has(input:focus-visible) {
  outline: 2px solid var(--text);
  outline-offset: -2px;
}

.seek input {
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0;
  background: none;
  outline: 0;
}

nav {
  padding: 0 8px 16px;
}

.views {
  justify-self: start;
  max-width: 100%;
}

.views :deep(button) {
  padding: 0 11px;
}

section h3 {
  padding: 14px 10px 6px;
  color: var(--muted);
  font-size: var(--fs-14);
  font-weight: 550;
}

.none {
  padding: var(--s3);
}

.older {
  width: 100%;
  margin-top: 8px;
}
</style>

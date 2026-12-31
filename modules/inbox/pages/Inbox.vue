<script setup>
/** Reçus, envoyés, pas envoyés : les messages à gauche, celui qu'on lit à droite. Sur téléphone, l'un puis l'autre. */
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { core, t, useAsync, usePlace } from 'decroche';

import { pathOf, readPlace } from '../address.js';
import { useMessages } from '../messages.js';
import MailPane from '../parts/MailPane.vue';
import MailRow from '../parts/MailRow.vue';
import NewMail from '../parts/NewMail.vue';
import Reading from '../parts/Reading.vue';
import { useUnsent } from '../unsent.js';
import { nameOf, openedNote, recipientsOf, subjectOf } from '../words.js';

const {
  data: boxes,
  error: boxesError,
  reload: loadBoxes,
} = useAsync(async () => {
  const found = await core.mail.boxes();
  if (!found.length) isAdmin.value = (await core.team.me()).role === 'admin';
  return found;
});
const isAdmin = ref(false);

const place = usePlace();
const at = computed(() => readPlace(place.value.rest));
const view = computed(() => at.value.view);
const uid = computed(() => at.value.uid);
const box = computed(
  () => boxes.value?.find(({ id }) => id === at.value.box) ?? boxes.value?.[0] ?? null,
);
const boxId = computed(() => box.value?.id ?? null);
const folder = computed(() => (view.value === 'unsent' ? null : view.value));

const unsent = useUnsent(boxes);
const messages = useMessages(boxId, folder, unsent.load);
const {
  typed,
  search,
  searchNow,
  unreadOnly,
  opened,
  lines,
  threads,
  unread,
  more,
  loading,
  error,
} = messages;
watch([boxId, view], () => boxId.value && unsent.load());

const views = computed(() => [
  { value: 'inbox', label: t('Reçus') },
  { value: 'sent', label: t('Envoyés') },
  { value: 'unsent', label: t('Pas envoyés'), count: unsent.count.value || null },
]);
const listLabel = computed(() => views.value.find(({ value }) => value === view.value).label);
const show = (next, id = boxId.value) => core.ui.go({ to: pathOf(next, next !== 'unsent' && id) });
const OPENED = [
  { value: '', label: t('Tous') },
  { value: 'yes', label: t('Ouverts') },
  { value: 'no', label: t('Pas ouverts') },
];

const empty = computed(() => {
  if (search.value) return t('Aucun message ne correspond.');
  if (view.value === 'inbox')
    return unreadOnly.value ? t('Tu as tout lu.') : t('Aucun message pour l’instant.');
  if (opened.value === 'yes') return t('Aucun e-mail ouvert pour l’instant.');
  if (opened.value === 'no') return t('Tous tes e-mails suivis ont été ouverts.');
  return t('Tu n’as rien envoyé de cette boîte.');
});

/** Ce que dit une ligne, reçue ou envoyée */
function rowOf(thread) {
  const [line] = thread;
  const sent = view.value === 'sent';
  // À plusieurs, le nom d'un seul client tromperait
  const client = (!sent || line.to.length < 2) && line.client;
  return {
    to: pathOf(view.value, boxId.value, line.uid),
    name: client ? client.name : sent ? recipientsOf(line) : nameOf(line.from),
    subject: subjectOf(line.subject),
    at: line.at,
    current: thread.some((item) => item.uid === uid.value),
    count: thread.length,
    hasFiles: thread.some((item) => item.hasFiles),
    unread: !sent && thread.some((item) => !item.seen),
    answered: !sent && line.answered,
    ...(sent && openedNote(line)),
  };
}
const latest = computed(
  () =>
    threads.value.find((thread) => thread.some((line) => line.uid === uid.value))?.[0].uid ??
    uid.value,
);

/* ---- À droite ---- */
const pane = ref(null);
const paneKey = computed(() => `${view.value}:${boxId.value}:${uid.value}`);
const subject = ref('');
watch(paneKey, () => (subject.value = ''));
const title = computed(() => {
  if (!box.value) return undefined;
  return at.value.writing ? t('Nouvel e-mail') : uid.value ? subject.value : undefined;
});

/** Parti : on le retrouve dans « Envoyés », où sa copie se range juste après */
let copied = 0;
function onSent() {
  show('sent');
  copied = setTimeout(() => messages.read({ quiet: true }), 2500);
}
onBeforeUnmount(() => clearTimeout(copied));
</script>

<template>
  <Split
    :label="listLabel"
    :open="at.writing || !!uid"
    :title="title"
    :back="at.writing ? '' : pathOf(view)"
  >
    <template #side>
      <header>
        <div class="title">
          <component :is="title === undefined ? 'h1' : 'h2'">{{ t('E-mails') }}</component>
          <template v-if="box">
            <Link class="btn sm write" to="new"
              ><Icon name="edit" :size="16" />{{ t('Écrire') }}</Link
            >
            <button
              type="button"
              class="btn ghost icon"
              :disabled="loading"
              :aria-label="t('Relever les messages')"
              :title="t('Relever les messages')"
              @click="folder ? messages.read() : unsent.load()"
            >
              <Spinner v-if="loading && lines.length" :size="18" />
              <Icon v-else name="refresh" :size="18" />
            </button>
          </template>
        </div>
        <Segmented
          v-if="box"
          class="views"
          :model-value="view"
          :options="views"
          :label="t('E-mails affichés')"
          @update:model-value="(next) => show(next)"
        />
        <template v-if="box && folder">
          <Select
            v-if="boxes.length > 1"
            :model-value="boxId"
            :options="boxes.map(({ id, address }) => ({ value: id, label: address }))"
            :aria-label="t('Boîte affichée')"
            @update:model-value="(id) => show(view, id)"
          />
          <form class="seek" role="search" @submit.prevent="searchNow">
            <Icon name="search" :size="18" />
            <input
              v-model="typed"
              type="text"
              enterkeyhint="search"
              autocomplete="off"
              :aria-label="t('Chercher un message')"
              :placeholder="t('Chercher un message')"
            />
            <button
              v-if="typed"
              type="button"
              class="btn ghost icon sm"
              :aria-label="t('Effacer la recherche')"
              @click="((typed = ''), searchNow())"
            >
              <Icon name="x" />
            </button>
          </form>
          <div class="chips line" role="group" :aria-label="t('Filtrer')">
            <template v-if="folder === 'inbox'">
              <button
                type="button"
                class="chip sm"
                :aria-pressed="!unreadOnly"
                @click="unreadOnly = false"
              >
                {{ t('Tous') }}
              </button>
              <button
                type="button"
                class="chip sm"
                :aria-pressed="unreadOnly"
                @click="unreadOnly = true"
              >
                {{ t('Non lus') }}<span v-if="unread" class="count">{{ unread }}</span>
              </button>
            </template>
            <template v-else>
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
            </template>
          </div>
        </template>
      </header>

      <nav class="scroll" :aria-label="listLabel">
        <Reading v-if="!boxes" :error="boxesError" @retry="loadBoxes" />
        <p v-else-if="!box" class="none muted">{{ t('Aucune boîte à toi n’est connectée.') }}</p>
        <template v-else-if="!folder">
          <Reading v-if="!unsent.ready.value" :error="unsent.error.value" @retry="unsent.load" />
          <p v-else-if="!unsent.count.value" class="none muted">
            {{ t('Rien en attente : tout ce que tu as écrit est parti.') }}
          </p>
          <section v-for="group in unsent.groups.value" v-else :key="group.title">
            <h3>{{ group.title }}</h3>
            <ul class="list-plain">
              <MailRow v-for="{ key, ...line } in group.lines" :key="key" v-bind="line" />
            </ul>
          </section>
        </template>
        <Reading
          v-else-if="!lines.length && (loading || error)"
          :error="error"
          @retry="messages.read()"
        />
        <p v-else-if="!lines.length" class="none muted">{{ empty }}</p>
        <template v-else>
          <p v-if="error" class="notice danger" role="alert">{{ error }}</p>
          <ul class="list-plain">
            <MailRow v-for="thread in threads" :key="thread[0].uid" v-bind="rowOf(thread)" />
          </ul>
          <button
            v-if="more"
            type="button"
            class="btn ghost older"
            :disabled="loading"
            @click="messages.read({ next: true })"
          >
            {{ t('Voir les plus anciens') }}
          </button>
        </template>
      </nav>
    </template>

    <template v-if="uid && view === 'inbox'" #actions>
      <button
        type="button"
        class="btn ghost icon"
        :disabled="!pane?.ready"
        :aria-label="t('Marquer comme non lu')"
        :title="t('Marquer comme non lu')"
        @click="pane.markUnread()"
      >
        <Icon name="mail" :size="19" />
      </button>
    </template>
    <NewMail
      v-if="at.writing && box"
      :addresses="boxes.flatMap(({ addresses }) => addresses)"
      @sent="onSent"
    />
    <MailPane
      v-else-if="box && uid"
      ref="pane"
      :key="paneKey"
      :folder="folder"
      :box-id="boxId"
      :uid="uid"
      :addresses="box.addresses"
      :messages="messages"
      :latest="latest"
      @title="subject = $event"
    />
    <Empty
      v-else-if="boxes && !box"
      :title="t('Connecte ta boîte mail')"
      :text="t('Tes e-mails restent chez ton hébergeur. Toi seul peux les lire ici.')"
    >
      <Link v-if="isAdmin" class="btn primary" to="/settings/mailboxes/new">{{
        t('Ajouter une boîte')
      }}</Link>
    </Empty>
    <Empty
      v-else-if="box"
      :title="t('Choisis un message')"
      :text="t('Toi seul vois cette page. Tes e-mails restent dans ta boîte, rien n’est copié.')"
    />
  </Split>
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

<script setup lang="ts">
/** Le fil d'un client : ce qui s'est passé, du plus ancien au plus récent, comme dans une messagerie. */
import { computed, ref } from 'vue';

import { tr } from '../../shared/i18n';
import { safeUrl } from '../../shared/safe-url';
import type { LeadDetail } from '../../shared/types';
import { api } from '../api';
import Face from '../brand/Face.vue';
import Handset from '../brand/Handset.vue';
import Icon from '../components/Icon.vue';
import PhotoViewer from '../components/PhotoViewer.vue';
import { useLead } from '../components/panel/context';
import RichTextView from '../components/ui/RichTextView.vue';
import { toast } from '../feedback';
import { hostOf, leadName } from '../leads';
import ModuleSlot from '../modules/ModuleSlot.vue';
import { photoMarks } from '../modules/registry';
import { allLeadPhotos, viewerPhotos } from '../photos';
import { threadOf, type ThreadEntry } from './thread';
import { aboutOpens, opensSummary, opensText } from './opens';
import { hourOf, opening } from './words';

const props = defineProps<{ view: 'history' | 'notes' | 'mail' }>();

const ctx = useLead();
const lead = computed(() => ctx.lead.value as LeadDetail);
const timeline = computed(() => threadOf(lead.value));
const days = computed(() =>
  timeline.value
    .map(({ day, entries }) => ({
      day,
      entries: entries.filter(({ kind, email, statusNote }) => {
        if (props.view === 'notes') return kind === 'note' || !!statusNote;
        const isMail = kind === 'sent' || kind === 'received' || !!email;
        return props.view === 'mail' ? isMail : kind !== 'note' && !isMail;
      }),
    }))
    .filter(({ entries }) => entries.length),
);

/** On s'est déjà parlé ou écrit : le reste (sa page créée, qui le suit) ne compte pas */
const met = computed(
  () =>
    lead.value.events.some(({ kind }) => kind === 'meeting_held') ||
    timeline.value.some(({ entries }) =>
      entries.some(({ kind }) => kind === 'call' || kind === 'sent' || kind === 'received'),
    ),
);
const site = computed(() => safeUrl(lead.value.website));
const photos = computed(() => {
  const { record, collection } = lead.value;
  return viewerPhotos(allLeadPhotos(record, collection), collection, photoMarks(lead.value));
});
const viewed = ref<number | null>(null);

const shownKeys = computed(() =>
  days.value.flatMap(({ entries }) => entries.map(({ key }) => key)),
);

/* ---- Un long e-mail ne prend pas toute la conversation ---- */
const LONG = 420;
const unfolded = ref(new Set<string>());
const isLong = ({ text }: ThreadEntry) => (text?.length ?? 0) > LONG;
const isFolded = (entry: ThreadEntry) => isLong(entry) && !unfolded.value.has(entry.key);
function toggle(key: string): void {
  const next = new Set(unfolded.value);
  if (!next.delete(key)) next.add(key);
  unfolded.value = next;
}

/** Vient d'arriver : la bulle entre dans le fil */
const isNew = ({ at }: ThreadEntry) => Date.now() - Date.parse(at) < 3000;
/** Quelques mots se lisent centrés, une vraie note se lit à gauche */
const isParagraph = (text: string) => text.length > 90 || text.includes('\n');

/** « Annuler » la remet à sa place dans le fil */
async function removeNote(entry: ThreadEntry): Promise<void> {
  const { eventId, text, at, includeInAi = true } = entry;
  const notes = `/leads/${ctx.id.value}/notes`;
  if (!(await ctx.act('note', () => api.delete<LeadDetail>(`${notes}/${eventId}`)))) return;
  toast(tr('Note supprimée'), 'ok', undefined, {
    label: tr('Annuler'),
    run: () => void ctx.act('note', () => api.post<LeadDetail>(notes, { text, at, includeInAi })),
  });
}
</script>

<template>
  <p v-if="view === 'notes' && !days.length" class="muted">
    {{ tr('Aucune note pour ce client.') }}
  </p>
  <p v-else-if="view === 'mail' && !days.length" class="muted">
    {{ tr('Aucun e-mail avec ce client.') }}
  </p>
  <div v-else-if="view === 'history' && !met" class="intro">
    <Face :src="lead.photo" :name="leadName(lead)" :size="112" />
    <h2>{{ tr('Vous ne vous êtes jamais parlé.') }}</h2>
    <p v-if="!lead.blockedBy.length" class="muted">
      {{ tr('Pour commencer : « {words} »', { words: opening(lead) }) }}
    </p>
    <div v-if="photos.length > 1" class="photos">
      <button
        v-for="(photo, index) in photos.slice(0, 4)"
        :key="photo.url"
        type="button"
        :aria-label="tr('Voir la photo {number}', { number: index + 1 })"
        @click="viewed = index"
      >
        <img
          :src="safeUrl(photo.url) ?? undefined"
          alt=""
          loading="lazy"
          decoding="async"
          referrerpolicy="no-referrer"
        />
        <span v-if="index === 3 && photos.length > 4">+{{ photos.length - 4 }}</span>
      </button>
    </div>
    <a v-if="site" :href="site" target="_blank" rel="noopener noreferrer" class="link">{{
      tr('Voir {site}', { site: hostOf(lead.website) })
    }}</a>
  </div>

  <p v-if="view === 'mail' && lead.sentEmails" class="muted count">
    {{ opensSummary(lead.sentEmails) }}
  </p>
  <template v-for="group in days" :key="group.day">
    <h3 class="day">{{ group.day }}</h3>
    <template v-for="entry in group.entries" :key="entry.key">
      <div
        v-if="entry.kind === 'sent' || entry.kind === 'received'"
        class="msg"
        :class="{ in: entry.kind === 'received', fresh: isNew(entry) }"
      >
        <div :class="entry.kind === 'received' ? 'them' : 'me'">
          <p v-if="entry.to" class="whom">{{ tr('À {address}', { address: entry.to }) }}</p>
          <p v-if="entry.title" class="subject">{{ entry.title }}</p>
          <p v-if="entry.text" class="said" :class="{ folded: isFolded(entry) }">
            {{ entry.text }}
          </p>
          <button v-if="isLong(entry)" type="button" class="link" @click="toggle(entry.key)">
            {{ isFolded(entry) ? tr('Lire la suite') : tr('Replier') }}
          </button>
        </div>
        <p class="when">
          <template v-if="entry.by">{{ entry.by }}, </template
          ><time :datetime="entry.at">{{ hourOf(entry.at) }}</time>
          <span
            v-if="entry.opens"
            class="opens"
            :class="{ yes: entry.opens.openedAt }"
            :title="aboutOpens(entry.opens)"
            ><Icon v-if="entry.opens.openedAt" name="eye" :size="14" />{{
              opensText(entry.opens)
            }}</span
          >
        </p>
      </div>

      <div v-else class="ev" :class="[entry.kind, { fresh: isNew(entry), danger: entry.danger }]">
        <p class="what">
          <Handset v-if="entry.kind === 'call'" :size="18" :down="entry.missed" />
          <Icon v-else-if="entry.icon" :name="entry.icon" :size="15" />
          <RouterLink
            v-if="entry.leadPage"
            :to="`/clients/${lead.id}/${entry.leadPage}`"
            class="name"
            >{{ entry.title }}</RouterLink
          >
          <span v-else class="name">{{ entry.title }}</span>
          <span class="when"
            ><template v-if="entry.by">{{ entry.by }}, </template
            ><time :datetime="entry.at">{{ hourOf(entry.at) }}</time></span
          >
          <button
            v-if="entry.kind === 'note'"
            type="button"
            class="drop tap"
            :aria-label="tr('Supprimer cette note')"
            :title="tr('Supprimer cette note')"
            @click="removeNote(entry)"
          >
            <Icon name="x" :size="14" />
          </button>
        </p>
        <RichTextView
          v-if="entry.text"
          :value="entry.text"
          class="words"
          :class="{ left: isParagraph(entry.text) }"
        />
        <ModuleSlot name="thread-entry" :entry="entry" />
      </div>
    </template>
  </template>

  <ModuleSlot name="thread-end" :view="view" :keys="shownKeys" />
  <PhotoViewer v-model:index="viewed" :photos="photos" />
</template>

<style scoped>
.intro {
  display: grid;
  justify-items: center;
  gap: 8px;
  padding: 24px 0 22px;
  text-align: center;
}

.intro h2 {
  margin-top: 14px;
  font-size: 22px;
  letter-spacing: -0.02em;
}

.intro > p {
  max-width: 46ch;
}

.photos {
  display: flex;
  gap: 8px;
  margin: 14px 0 6px;
}

.photos button {
  position: relative;
  overflow: hidden;
  width: 104px;
  height: 78px;
  padding: 0;
  border: 0;
  border-radius: 14px;
  background: var(--sunken);
  cursor: pointer;
}

.photos button:focus-visible {
  outline-offset: 3px;
}

.photos img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform var(--t-slow) var(--ease);
}

.photos button:hover img {
  transform: scale(1.05);
}

.photos span {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: rgb(18 36 26 / 55%);
  color: var(--on-primary);
  font-weight: 600;
}

.day {
  margin: 26px 0 14px;
  color: var(--muted);
  font-size: var(--fs-13);
  font-weight: 400;
  letter-spacing: 0;
  text-align: center;
}

.msg {
  display: flex;
  align-items: flex-end;
  justify-content: flex-end;
  gap: 9px;
  margin: 8px 0;
}

.msg.in {
  flex-direction: row-reverse;
}

.msg .me {
  margin-left: 0;
}

.msg .when {
  padding-bottom: 3px;
}

.whom {
  color: var(--text-2);
  font-size: var(--fs-13);
  overflow-wrap: anywhere;
}

.subject {
  font-weight: 600;
}

.said {
  white-space: pre-line;
}

.folded {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 7;
}

.msg .link {
  margin-top: 4px;
  color: var(--text-2);
  font-size: var(--fs-14);
}

.when {
  flex: none;
  color: var(--muted);
  font-size: var(--fs-13);
  white-space: nowrap;
}

.count {
  text-align: center;
}

.opens {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 5px;
}

.opens.yes {
  color: var(--text);
  font-weight: 550;
}

.ev {
  display: grid;
  justify-items: center;
  gap: 4px;
  max-width: 560px;
  margin: 14px auto;
}

.what {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0 9px;
  text-align: center;
}

/* Ce qu'on a fait ensemble se voit, le reste s'efface */
.call .name,
.note .name {
  font-weight: 600;
}

.event {
  color: var(--muted);
  font-size: var(--fs-14);
}

.event.danger .what {
  color: var(--danger);
}

.event a.name:hover {
  color: var(--text);
  text-decoration: underline;
  text-underline-offset: 3px;
}

/* Ce qu'on a écrit se lit d'abord : encre sur fond, les repères autour restent gris */
.words {
  max-width: 100%;
  padding: 11px 16px;
  border-radius: var(--r-bubble);
  background: var(--sunken);
  color: var(--text);
  font-size: var(--fs-15);
  text-align: center;
  overflow-wrap: anywhere;
}

.words.left {
  width: 100%;
  text-align: left;
}

.ev :deep(.why) {
  width: 100%;
  margin-top: 6px;
}

.drop {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  margin: 0 -28px 0 -4px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  color: var(--muted);
  cursor: pointer;
}

.drop:hover {
  background: var(--sunken);
  color: var(--text);
}

@media (hover: hover) {
  .drop {
    opacity: 0;
  }

  .ev:hover .drop,
  .drop:focus-visible {
    opacity: 1;
  }
}

.fresh {
  animation: pop 0.45s var(--ease);
}

@keyframes pop {
  from {
    opacity: 0;
    transform: translateY(22px) scale(0.94);
  }
}

@media (max-width: 860px) {
  .photos button {
    width: 76px;
    height: 60px;
  }

  .msg {
    flex-direction: column;
    align-items: flex-end;
    gap: 3px;
  }

  .msg.in {
    flex-direction: column;
    align-items: flex-start;
  }

  .msg :is(.me, .them) {
    max-width: 88%;
  }

  .msg .when {
    padding: 0 6px;
  }
}
</style>

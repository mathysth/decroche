<script setup lang="ts">
/** One thing to do: the time, with whom, how to reach them, and the action that settles it without changing page. */
import { computed } from 'vue';
import { useRouter } from 'vue-router';

import { tr } from '../../shared/i18n';
import { richTextExcerpt } from '../../shared/rich-text';
import Handset from '../brand/Handset.vue';
import Icon from '../components/Icon.vue';
import UiMenu, { type MenuItem } from '../components/ui/UiMenu.vue';
import { ask } from '../feedback';
import { fromLocalInput } from '../format';
import { leadName } from '../leads';
import { startCall } from '../clients/call';
import { opensText } from '../clients/opens';
import { plan, setLinkSent, useGestures } from '../clients/gestures';
import {
  linkOf,
  meetingHeld,
  meetingMissed,
  openMeeting,
  placeText,
  removeMeeting,
} from '../clients/meetings';
import { phoneOf, ring } from '../clients/phones';
import { ago, hourOf, isLate, isPast, shortDay, slots, verbOf, withName } from '../clients/words';
import { statusesOf } from '../../shared/statuses';
import { statusDot, statusLabel } from '../statuses';
import type { AgendaItem } from './days';

const props = defineProps<{ item: AgendaItem }>();
const router = useRouter();
const { closeFile } = useGestures();

const lead = computed(() => props.item.lead);
const todo = computed(() => props.item.todo);
const meeting = computed(() => (todo.value.kind === 'meeting' ? todo.value.meeting : null));
const name = computed(() => leadName(lead.value));
const phone = computed(() => phoneOf(lead.value));
const late = computed(() => isLate(todo.value));
const when = computed(() => {
  const { at } = todo.value;
  if (todo.value.kind === 'silent') return tr('{days} jours', { days: todo.value.days });
  if (!at) return '';
  return late.value ? shortDay(at) : hourOf(at);
});

/** When we wrote to them, and the call there has been since */
const written = computed(() => {
  const { awaitingSince, lastCallAt, sentEmails } = lead.value;
  if (!awaitingSince) return '';
  return [
    tr('E-mail envoyé {ago}', { ago: ago(awaitingSince) }),
    sentEmails && opensText(sentEmails.last).toLowerCase(),
    lastCallAt && lastCallAt > awaitingSince && tr('appelé {ago}', { ago: ago(lastCallAt) }),
  ]
    .filter(Boolean)
    .join(', ');
});

/** “Call Anne back, 06 12 34 56 78”: who you are talking to is read before dialing */
const what = computed(() => {
  if (meeting.value)
    return [tr('Rendez-vous'), meeting.value.contactName, placeText(meeting.value)]
      .filter(Boolean)
      .join(', ');
  if (todo.value.kind === 'silent') return written.value;
  const verb = verbOf(todo.value, lead.value);
  if (todo.value.kind === 'call')
    return [verb, phone.value?.name, phone.value?.label].filter(Boolean).join(', ');
  return [verb, lead.value.email && withName(lead.value, lead.value.email)]
    .filter(Boolean)
    .join(', ');
});
const about = computed(() =>
  todo.value.kind === 'reply'
    ? (lead.value.replyExcerpt ?? '')
    : meeting.value?.note || richTextExcerpt(lead.value.lastNote ?? ''),
);

function call(): void {
  if (!phone.value) return;
  ring(phone.value);
  startCall(lead.value, phone.value);
  void router.push(`/clients/${lead.value.id}/discussion`);
}
const join = computed(() => meeting.value && linkOf(meeting.value));

/* ---- The rest: move, remove ---------- */
const MOVE = 'move:';
const menu = computed<MenuItem[]>(() => {
  const link: MenuItem = {
    key: 'link',
    label: tr('Lien envoyé'),
    icon: 'link',
    on: !!lead.value.linkSentAt,
    separated: true,
  };
  if (meeting.value)
    return [
      { key: 'edit', label: tr('Déplacer ou modifier'), icon: 'edit' },
      { key: 'missed', label: tr('Il n’est pas venu'), icon: 'x' },
      ...(isPast(meeting.value.at)
        ? []
        : [{ key: 'held', label: tr('C’est fait'), icon: 'check' as const }]),
      link,
      {
        key: 'remove',
        label: tr('Retirer le rendez-vous'),
        icon: 'trash',
        danger: true,
        separated: true,
      },
    ];
  const move: MenuItem[] =
    todo.value.kind === 'reply'
      ? []
      : [
          ...slots().map(({ label, at }, index) => ({
            key: MOVE + at,
            label,
            group: index
              ? undefined
              : todo.value.kind === 'silent'
                ? tr('Lui écrire plus tard')
                : todo.value.at
                  ? tr('Déplacer')
                  : tr('Choisir une date'),
          })),
          { key: 'date', label: tr('Une autre date…') },
        ];
  return [
    ...move,
    {
      key: 'meeting',
      label: tr('Prévoir un rendez-vous'),
      icon: 'calendar',
      separated: !!move.length,
    },
    { ...link, separated: false },
  ];
});
const planned = computed(() =>
  todo.value.kind === 'email' || todo.value.kind === 'silent' ? 'email' : 'call',
);
async function pick(key: string): Promise<void> {
  if (key.startsWith(MOVE))
    await plan(lead.value, planned.value, fromLocalInput(key.slice(MOVE.length)));
  else if (key === 'date') {
    const value = await ask({
      title: tr('Quand ?'),
      confirmLabel: tr('Choisir'),
      dateTime: { label: tr('Date et heure') },
    });
    if (value) await plan(lead.value, planned.value, fromLocalInput(value));
  } else if (key === 'link') await setLinkSent(lead.value, !lead.value.linkSentAt);
  else if (key === 'meeting') openMeeting(lead.value);
  else if (!meeting.value) return;
  else if (key === 'edit') openMeeting(lead.value, meeting.value);
  else if (key === 'held') await meetingHeld(lead.value, meeting.value);
  else if (key === 'missed') await meetingMissed(lead.value, meeting.value);
  else await removeMeeting(lead.value, meeting.value);
}
</script>

<template>
  <li>
    <div class="item">
      <span class="when num" :class="{ late }">{{ when }}</span>
      <span class="kind" aria-hidden="true">
        <Handset v-if="todo.kind === 'call'" :size="18" />
        <Icon
          v-else
          :name="todo.kind === 'meeting' ? 'calendar' : todo.kind === 'reply' ? 'message' : 'mail'"
          :size="18"
        />
      </span>
      <div class="text">
        <p class="top">
          <RouterLink :to="`/clients/${lead.id}`" class="name">{{ name }}</RouterLink>
          <span v-for="key in statusesOf(lead)" :key="key" class="mark"
            ><span
              class="status-dot"
              :style="{ background: statusDot(key) }"
              aria-hidden="true"
            ></span
            >{{ statusLabel(key) }}</span
          >
          <span v-if="lead.linkSentAt" class="mark"
            ><Icon name="link" :size="14" />{{ tr('Lien envoyé') }}</span
          >
        </p>
        <p class="what">{{ what }}</p>
        <p v-if="about" class="about ellipsis" :title="about">{{ about }}</p>
      </div>
      <div class="acts">
        <template v-if="meeting">
          <button
            v-if="isPast(meeting.at)"
            type="button"
            class="btn sm"
            @click="meetingHeld(lead, meeting)"
          >
            {{ tr('C’est fait') }}
          </button>
          <a v-if="join && !late" :href="join" target="_blank" rel="noopener" class="btn sm">{{
            tr('Rejoindre')
          }}</a>
        </template>
        <button
          v-else-if="todo.kind === 'call' && phone"
          type="button"
          class="btn sm"
          @click="call"
        >
          {{ tr('Appeler') }}
        </button>
        <RouterLink
          v-else
          :to="{
            path: `/clients/${lead.id}`,
            query: todo.kind === 'call' ? undefined : { write: 'mail' },
          }"
          class="btn sm"
          >{{
            todo.kind === 'call'
              ? tr('Ouvrir')
              : todo.kind === 'reply'
                ? tr('Répondre')
                : todo.kind === 'silent'
                  ? tr('Le relancer')
                  : tr('Écrire')
          }}</RouterLink
        >
        <button
          v-if="todo.kind === 'silent'"
          type="button"
          class="btn ghost sm"
          @click="closeFile(lead)"
        >
          {{ tr('Fermer') }}
        </button>
      </div>
      <div class="more">
        <UiMenu
          :items="menu"
          icon="more"
          :aria-label="tr('Autres actions pour {name}', { name })"
          align="end"
          button-class="btn ghost icon sm"
          @select="pick"
        />
      </div>
    </div>
  </li>
</template>

<style scoped>
/* The line adapts to the space it has, not to the screen */
li {
  container-type: inline-size;
}

li + li {
  border-top: 1px solid var(--line-soft);
}

.item {
  display: grid;
  grid-template-columns: 72px 18px minmax(0, 1fr) auto auto;
  gap: 0 var(--s3);
  align-items: center;
  min-height: 66px;
  padding: 11px 0;
}

.when {
  font-weight: 600;
}

.when.late {
  color: var(--danger);
}

.kind {
  color: var(--muted);
}

.top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 var(--s3);
}

.name {
  position: relative;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.name:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.mark {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--muted);
  font-size: var(--fs-13);
}

.what {
  overflow-wrap: anywhere;
}

.about {
  color: var(--muted);
  font-size: var(--fs-14);
}

.acts {
  display: flex;
  gap: var(--s2);
}

@container (max-width: 560px) {
  .item {
    grid-template-columns: 18px minmax(0, 1fr) auto;
    gap: 2px var(--s3);
  }

  .kind {
    grid-row: 1;
    grid-column: 1;
    align-self: start;
    margin-top: 3px;
  }

  .text {
    grid-row: 1;
    grid-column: 2;
  }

  .more {
    grid-row: 1;
    grid-column: 3;
    align-self: start;
  }

  .when {
    grid-row: 2;
    grid-column: 2;
  }

  .acts {
    grid-row: 2;
    grid-column: 2 / -1;
    justify-self: end;
    margin-top: var(--s1);
  }
}

@media (max-width: 860px) {
  .name::after {
    content: '';
    position: absolute;
    inset: -11px -8px;
  }
}
</style>

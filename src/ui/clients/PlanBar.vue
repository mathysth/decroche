<script setup lang="ts">
/**
 * Ce qui est prévu avec un client, en haut de sa page : le voir, lui répondre, l'appeler, lui écrire. Tout est là quelle que soit la
 * vue ouverte, se déplace ou se retire d'un geste, et « Rien de prévu » n'est dit que si c'est vrai.
 */
import { computed, ref, watch } from 'vue';

import { tr } from '../../shared/i18n';
import { emailStepLabel } from '../../shared/outbox';
import type { LeadDetail } from '../../shared/types';
import { api } from '../api';
import Handset from '../brand/Handset.vue';
import Icon from '../components/Icon.vue';
import { useLead } from '../components/panel/context';
import UiCheckbox from '../components/ui/UiCheckbox.vue';
import UiSwitch from '../components/ui/UiSwitch.vue';
import { fromLocalInput, toLocalInput } from '../format';
import { isFirstCall, todosOf, type Todo } from '../stages';
import { plan, setLinkSent, useGestures, type Planned } from './gestures';
import { now } from './inbox';
import {
  linkOf,
  meetingHeld,
  meetingMissed,
  openMeeting,
  placeText,
  removeMeeting,
} from './meetings';
import { isAutomatic, nextMessage, useMail, type Written } from './mail';
import { isOnCall } from './run';
import { approveEmails } from './several';
import WhenChips from './WhenChips.vue';
import { dayDiff, dayInText, isLate, isPast, momentInText, shortDay, verbOf } from './words';

const emit = defineEmits<{
  /** Relire ou écrire ce message */
  write: [kind?: Written];
}>();

const ctx = useLead();
const lead = computed(() => ctx.lead.value as LeadDetail);
/** À ne plus contacter : le fil le dit déjà */
const over = computed(
  () => lead.value.role === 'ne_plus_contacter' || !!lead.value.blockedBy.length,
);
/** Avec un client gagné, il ne reste que des rendez-vous */
const won = computed(() => lead.value.role === 'compte_repris');
const auto = computed(() => (isAutomatic(lead.value) ? lead.value.autoSequenceDetail : null));

/**
 * Le plus proche d'abord, ce qui n'a pas de date en tête. Un client jamais appelé, sans date : le bouton vert suffit.
 * L'envoi automatique a sa propre ligne.
 */
const todos = computed(() => todosOf(lead.value, now.value));
const meetings = computed(() =>
  todos.value
    .flatMap((todo) => (todo.kind === 'meeting' ? [todo] : []))
    .sort((a, b) => a.at.localeCompare(b.at)),
);
const plans = computed(() =>
  todos.value
    .flatMap((todo) => (todo.kind === 'meeting' || todo.kind === 'silent' ? [] : [todo]))
    .filter(
      (todo) =>
        !isFirstCall(lead.value, todo) &&
        !(todo.kind === 'email' && auto.value && !lead.value.emailDueAt),
    )
    .sort((a, b) => (a.at ?? '').localeCompare(b.at ?? '')),
);
const silent = computed(() => todos.value.find(({ kind }) => kind === 'silent'));
const { closeFile } = useGestures();
/** Pendant l'appel, ses notes ont pris la place du message */
const canWrite = computed(() => !isOnCall(lead.value.id));

function whenOf(todo: Todo): string {
  if (!todo.at) return tr('dès que possible');
  return isLate(todo) ? tr('prévu {day}', { day: dayInText(todo.at) }) : momentInText(todo.at);
}

/* ---- Prévoir, déplacer, retirer ---- */
const choosing = ref<Planned | null>(null);
const adding = ref<Planned | null>(null);
/** Ce qui n'est pas encore prévu */
const addable = computed<Planned[]>(() => {
  if (won.value) return [];
  const has = (kind: Planned) => plans.value.some((todo) => todo.kind === kind);
  return [
    ...(has('call') ? [] : (['call'] as const)),
    ...(has('email') || auto.value ? [] : (['email'] as const)),
  ];
});
/** Quand il ne reste qu'un choix, le bouton dit lequel */
const addLabel = computed(() => {
  if (addable.value.length > 1) return tr('Prévoir un appel ou un e-mail');
  return addable.value[0] === 'call' ? tr('Prévoir un appel') : tr('Prévoir un e-mail');
});
watch(
  () => ctx.id.value,
  () => (choosing.value = adding.value = null),
);
function toggleMove(kind: Planned): void {
  adding.value = null;
  choosing.value = choosing.value === kind ? null : kind;
}
function toggleAdd(): void {
  choosing.value = null;
  adding.value = adding.value ? null : (addable.value[0] ?? null);
}
async function choose(kind: Planned, at: string): Promise<void> {
  if (!at) return;
  choosing.value = adding.value = null;
  await plan(lead.value, kind, fromLocalInput(at));
}
/** Un client à appeler le reste sans date : il n'y a rien à retirer */
const canRemove = (kind: Planned) =>
  kind === 'email'
    ? !!lead.value.emailDueAt
    : !!lead.value.nextActionAt &&
      !['a_appeler', 'pas_de_reponse', 'rappeler'].includes(lead.value.role);

/* ---- L'e-mail : lequel, et s'il est déjà écrit ---- */
const message = computed(() => nextMessage(lead.value));
const labelOf = (kind: Written) =>
  kind === 'free' ? tr('Message libre') : emailStepLabel(kind, lead.value);
const written = computed(() => {
  const text = lead.value.texts.find(({ kind }) => kind === message.value);
  return text && !text.sentAt ? text : null;
});
const about = computed(() => {
  const label = labelOf(message.value);
  if (written.value?.subject)
    return tr('{message} : « {subject} »', { message: label, subject: written.value.subject });
  return message.value === 'free' ? label : tr('{message}, pas encore écrit', { message: label });
});

/* ---- Les envois automatiques ---- */
const autoNext = computed(() => {
  const next = auto.value?.next;
  return next
    ? tr('Prochain : {message}, {when}', {
        message: labelOf(next.step).toLowerCase(),
        when: momentInText(next.scheduledFor),
      })
    : tr('Tous sont partis, on attend sa réponse.');
});
/** Le premier e-mail est parti, il n'a pas répondu : ses relances peuvent partir seules, s'il le faut */
const canAutomate = computed(
  () =>
    !auto.value &&
    !won.value &&
    lead.value.role !== 'pas_interesse' &&
    lead.value.automaticSending &&
    !lead.value.replyAt &&
    lead.value.sequence.stage === 'active' &&
    !!lead.value.sequence.next,
);
const { startFollowUps, preparing } = useMail();
async function stopSending(): Promise<void> {
  const current = auto.value;
  if (!current) return;
  await ctx.act(
    'stop',
    () => api.post<LeadDetail>(`/outbox/sequences/${current.id}/stop`),
    current.status === 'active' ? tr('Relances éteintes') : tr('E-mails retirés'),
  );
}
/** Les e-mails déjà partis gardent leur suivi */
async function setTracking(track: boolean): Promise<void> {
  const current = auto.value;
  if (!current) return;
  await ctx.act('tracking', () =>
    api.put<LeadDetail>(`/outbox/sequences/${current.id}/tracking`, { track }),
  );
}
</script>

<template>
  <section v-if="!over" class="plan" :aria-label="tr('Prévu')">
    <div
      v-for="{ at, meeting } in meetings"
      :key="meeting.id"
      class="item"
      :class="{ late: dayDiff(at) < 0 }"
    >
      <Icon name="calendar" :size="18" />
      <p>
        <span class="what"
          ><b>{{
            meeting.contactName
              ? tr('Rendez-vous avec {name}', { name: meeting.contactName })
              : tr('Rendez-vous')
          }}</b>
          {{ momentInText(at) }}</span
        >
        <span v-if="meeting.place || meeting.note" class="about">{{
          [placeText(meeting), meeting.note].filter(Boolean).join(', ')
        }}</span>
      </p>
      <div class="acts">
        <a
          v-if="linkOf(meeting) && dayDiff(at) >= 0"
          :href="linkOf(meeting)!"
          target="_blank"
          rel="noopener"
          class="link tap"
          >{{ tr('Rejoindre') }}</a
        >
        <template v-if="isPast(at)">
          <button type="button" class="link tap" @click="meetingHeld(lead, meeting)">
            {{ tr('C’est fait') }}
          </button>
          <button type="button" class="link tap" @click="meetingMissed(lead, meeting)">
            {{ tr('Il n’est pas venu') }}
          </button>
        </template>
        <button type="button" class="link tap" @click="openMeeting(lead, meeting)">
          {{ tr('Modifier') }}
        </button>
        <button type="button" class="link tap" @click="removeMeeting(lead, meeting)">
          {{ tr('Retirer') }}
        </button>
      </div>
    </div>

    <div v-if="silent" class="item">
      <Icon name="mail" :size="18" />
      <p>
        <span class="what"
          ><b>{{ verbOf(silent, lead) }}</b></span
        >
        <span class="about">{{ tr('Relance-le, ou ferme son dossier.') }}</span>
      </p>
      <div class="acts">
        <button v-if="canWrite" type="button" class="link tap" @click="emit('write', message)">
          {{ tr('Écrire maintenant') }}
        </button>
        <button type="button" class="link tap" @click="closeFile(lead)">
          {{ tr('Fermer le dossier') }}
        </button>
      </div>
    </div>

    <div v-for="todo in plans" :key="todo.kind" class="item" :class="{ late: isLate(todo) }">
      <Handset v-if="todo.kind === 'call'" :size="18" />
      <Icon v-else :name="todo.kind === 'reply' ? 'message' : 'mail'" :size="18" />
      <p>
        <span class="what"
          ><b>{{ verbOf(todo, lead) }}</b> {{ whenOf(todo) }}</span
        >
        <span v-if="todo.kind === 'email'" class="about">{{ about }}</span>
      </p>
      <div class="acts">
        <button
          v-if="todo.kind !== 'call' && canWrite"
          type="button"
          class="link tap"
          @click="emit('write', todo.kind === 'reply' || isAutomatic(lead) ? undefined : message)"
        >
          {{ todo.kind === 'email' && written ? tr('Relire et envoyer') : tr('Écrire maintenant') }}
        </button>
        <template v-if="todo.kind !== 'reply'">
          <button
            type="button"
            class="link tap"
            :aria-expanded="choosing === todo.kind"
            @click="toggleMove(todo.kind)"
          >
            {{ todo.at ? tr('Déplacer') : tr('Choisir une date') }}
          </button>
          <button
            v-if="canRemove(todo.kind)"
            type="button"
            class="link tap"
            @click="plan(lead, todo.kind, null)"
          >
            {{ tr('Retirer') }}
          </button>
        </template>
      </div>
      <WhenChips
        v-if="todo.kind !== 'reply' && choosing === todo.kind"
        confirm
        class="dates"
        :model-value="toLocalInput(todo.at)"
        :label="tr('Quand ?')"
        :today="todo.kind === 'email'"
        @update:model-value="choose(todo.kind, $event)"
      />
    </div>

    <div v-if="auto" class="item">
      <Icon name="mail" :size="18" />
      <p>
        <span v-if="auto.status === 'pending_approval'" class="what"
          ><b>{{ tr('Quatre e-mails sont prêts.') }}</b>
          {{ tr('Ils partent quand tu le dis.') }}</span
        >
        <span v-else class="what"
          ><b>{{ tr('Relances automatiques') }}</b></span
        >
        <span v-if="auto.status === 'active'" class="about">{{ autoNext }}</span>
        <span v-if="auto.dryRun" class="about">{{
          tr('Mode essai : rien ne part vraiment.')
        }}</span>
      </p>
      <div class="acts">
        <template v-if="auto.status === 'pending_approval'">
          <button type="button" class="link tap" @click="approveEmails([lead])">
            {{ tr('Envoyer') }}
          </button>
          <button
            v-if="canWrite"
            type="button"
            class="link tap"
            @click="emit('write', 'email_after_call')"
          >
            {{ tr('Relire') }}
          </button>
        </template>
        <button
          v-else-if="auto.next && canWrite"
          type="button"
          class="link tap"
          @click="emit('write', auto.next.step)"
        >
          {{ tr('Relire le prochain') }}
        </button>
        <button
          v-if="auto.status === 'pending_approval'"
          type="button"
          class="link tap"
          @click="stopSending"
        >
          {{ tr('Retirer') }}
        </button>
        <UiCheckbox
          :model-value="auto.trackOpens"
          :disabled="!!ctx.busy.value"
          :label="tr('Savoir s’il les ouvre')"
          @update:model-value="setTracking"
        />
      </div>
      <UiSwitch
        v-if="auto.status === 'active'"
        :model-value="true"
        :disabled="!!ctx.busy.value"
        :aria-label="tr('Relances automatiques')"
        @update:model-value="stopSending"
      />
    </div>
    <div v-else-if="canAutomate" class="item">
      <Icon name="mail" :size="18" />
      <p>
        <span class="what"
          ><b>{{ tr('Relances automatiques') }}</b></span
        >
        <span class="about" role="status">{{
          preparing
            ? tr('J’écris les relances… {done} sur {total}', preparing)
            : tr('Éteintes. Allumées, elles partent seules jusqu’à sa réponse.')
        }}</span>
      </p>
      <UiSwitch
        :model-value="false"
        :disabled="!!ctx.busy.value"
        :aria-label="tr('Relances automatiques')"
        @update:model-value="startFollowUps"
      />
    </div>

    <div class="foot">
      <button
        v-if="addable.length"
        type="button"
        class="btn ghost sm"
        :aria-expanded="!!adding"
        @click="toggleAdd"
      >
        <Icon name="plus" :size="15" />{{ addLabel }}
      </button>
      <button type="button" class="btn ghost sm" @click="openMeeting(lead)">
        <Icon name="calendar" :size="15" />{{ tr('Prévoir un rendez-vous') }}
      </button>
      <UiCheckbox
        class="sent"
        :model-value="!!lead.linkSentAt"
        :label="
          lead.linkSentAt
            ? tr('Lien envoyé, {day}', { day: shortDay(lead.linkSentAt).toLowerCase() })
            : tr('Lien envoyé')
        "
        @update:model-value="setLinkSent(lead, $event)"
      />
    </div>
    <div v-if="adding" class="new">
      <div v-if="addable.length > 1" class="segmented" role="group" :aria-label="tr('Prévoir')">
        <button
          v-for="kind in addable"
          :key="kind"
          type="button"
          :aria-pressed="adding === kind"
          @click="adding = kind"
        >
          <Handset v-if="kind === 'call'" :size="15" /><Icon v-else name="mail" :size="15" />{{
            kind === 'call' ? tr('Un appel') : tr('Un e-mail')
          }}
        </button>
      </div>
      <WhenChips
        confirm
        model-value=""
        :label="adding === 'call' ? tr('Prévoir un appel') : tr('Prévoir un e-mail')"
        :today="adding === 'email'"
        @update:model-value="choose(adding, $event)"
      />
    </div>
  </section>
</template>

<style scoped>
.plan {
  flex: none;
  padding: 4px 20px;
  border-bottom: 1px solid var(--line);
}

.item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  padding: 8px 0;
}

.item + .item {
  border-top: 1px solid var(--line-soft);
}

.item > svg {
  flex: none;
}

.item p {
  display: grid;
  flex: 1 1 240px;
  min-width: 0;
}

.late > svg,
.late .what {
  color: var(--danger);
}

.about {
  overflow: hidden;
  color: var(--muted);
  font-size: var(--fs-14);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.acts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 16px;
  color: var(--text-2);
  font-size: var(--fs-14);
}

.acts .link {
  padding: 4px 0;
}

.acts .link:hover {
  color: var(--text);
}

.dates {
  flex-basis: 100%;
  padding: 4px 0;
}

.foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 8px;
}

.sent {
  margin-left: auto;
  font-size: var(--fs-14);
}

.foot .btn:first-child {
  margin-left: -12px;
}

.new {
  display: grid;
  justify-items: start;
  gap: 8px;
  padding: 4px 0 8px;
}

@media (max-width: 860px) {
  .plan {
    padding: 2px 16px;
  }

  .item p {
    flex-basis: 0;
  }

  /* Sous le texte, et l'interrupteur reste à droite */
  .acts {
    order: 1;
    flex-basis: 100%;
    padding-left: 30px;
  }

  .acts .link {
    padding: 7px 0;
  }
}
</style>

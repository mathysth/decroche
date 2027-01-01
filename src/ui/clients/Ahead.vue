<script setup lang="ts">
/**
 * What comes next with a client, at the bottom of the thread: a reply to give, the message series, or a way to get back
 * in touch. The planned call and email are at the top, in PlanBar.
 */
import { computed, ref } from 'vue';

import { tr } from '../../shared/i18n';
import { emailStepLabel } from '../../shared/outbox';
import {
  EMAIL_KINDS,
  type EmailKind,
  type FollowUpOutcome,
  type LeadDetail,
} from '../../shared/types';
import { api, errorMessage } from '../api';
import Icon from '../components/Icon.vue';
import { useLead } from '../components/panel/context';
import { toast } from '../feedback';
import { fromLocalInput } from '../format';
import { setLeadStatus, toastUndo } from '../leads';
import { afterRefusal, wonText } from '../modules/registry';
import { todosOf } from '../stages';
import { statusFor } from '../statuses';
import { now } from './inbox';
import { isAutomatic, type Written } from './mail';
import { openMeeting } from './meetings';
import { isOnCall } from './run';
import WhenChips from './WhenChips.vue';
import { dayInText, momentInText } from './words';

const props = defineProps<{ email: boolean }>();
const emit = defineEmits<{
  /** Reread or write this message, just below */
  write: [kind?: Written];
}>();

const ctx = useLead();
const { busy } = ctx;
const lead = computed(() => ctx.lead.value as LeadDetail);
const sequence = computed(() => lead.value.sequence);
const auto = computed(() =>
  props.email && isAutomatic(lead.value) ? lead.value.autoSequenceDetail : null,
);

const replies = computed(() => todosOf(lead.value, now.value).some(({ kind }) => kind === 'reply'));
/** During the call, its notes have taken the message's place */
const canWrite = computed(() => !isOnCall(lead.value.id));

/* ---- Get back in touch ---- */
const again = ref(false);
async function callAgain(at: string): Promise<void> {
  const nextActionAt = fromLocalInput(at);
  if (!nextActionAt) return;
  again.value = false;
  try {
    const detail = await setLeadStatus(lead.value.id, statusFor('call_back'), {
      nextActionAt,
      exact: true,
    });
    toastUndo(tr('Call planned for {when}', { when: momentInText(nextActionAt) }), detail);
  } catch (error) {
    toast(errorMessage(error), 'danger');
  }
}

const labelOf = (kind: Written) =>
  kind === 'free' ? tr('Your own message') : emailStepLabel(kind, lead.value);
const textOf = (kind: Written) => lead.value.texts.find((text) => text.kind === kind);
/* ---- The following messages --- */
const listing = ref(false);
const steps = computed(() =>
  EMAIL_KINDS.map((kind) => {
    const mail = auto.value?.emails.find((item) => item.step === kind);
    const sentAt = mail?.sentAt ?? sequence.value.steps.find((step) => step.kind === kind)?.sentAt;
    const dueAt =
      mail?.scheduledFor ?? sequence.value.steps.find((step) => step.kind === kind)?.dueAt;
    const state = sentAt
      ? tr('sent {day}', { day: dayInText(sentAt) })
      : mail?.status === 'failed'
        ? tr('not sent')
        : dueAt
          ? momentInText(dueAt)
          : textOf(kind)
            ? tr('ready')
            : tr('to write');
    return { kind, label: labelOf(kind), sent: !!sentAt, failed: mail?.status === 'failed', state };
  }),
);
const left = computed(() => steps.value.filter((step) => !step.sent).length);
const isStarted = computed(
  () => sequence.value.stage === 'active' || sequence.value.stage === 'finished',
);

function resume(): void {
  void ctx.act(
    'outcome',
    () => api.post<LeadDetail>(`/leads/${ctx.id.value}/follow-up/resume`),
    tr('Follow-ups are back on'),
  );
}

/* ---- They replied ---- */
const OUTCOMES: { key: FollowUpOutcome; label: string }[] = [
  { key: 'reply_positive', label: tr('Interested') },
  { key: 'meeting_booked', label: tr('Meeting booked') },
  { key: 'reply_negative', label: tr('Not interested') },
];
const answering = ref(false);
/** All four messages are sent: this is the only question left */
const asksAnswer = computed(
  () => replies.value || answering.value || (sequence.value.stage === 'finished' && !auto.value),
);
const answers = computed(() =>
  replies.value
    ? OUTCOMES
    : [...OUTCOMES, { key: 'no_reply' as const, label: tr('Still nothing') }],
);
const answer = ref('');
async function noteAnswer(outcome: FollowUpOutcome): Promise<void> {
  const done = await ctx.act(
    'outcome',
    () =>
      api.post<LeadDetail>(`/leads/${ctx.id.value}/follow-up/outcome`, {
        outcome,
        note: answer.value.trim() || null,
      }),
    tr('Noted'),
  );
  if (!done) return;
  answer.value = '';
  answering.value = false;
  // The date is entered while you have it in mind
  if (outcome === 'meeting_booked') openMeeting(lead.value);
  if (outcome === 'reply_negative') await refused(tr('Negative reply to an email'));
}
/** A module can offer to store what it had prepared: the displayed record is replaced */
async function refused(reason: string): Promise<void> {
  if (ctx.lead.value) ctx.lead.value = await afterRefusal(ctx.lead.value, reason);
}
function settle(): void {
  void ctx.act(
    'outcome',
    () => api.post<LeadDetail>(`/outbox/leads/${ctx.id.value}/reply-handled`),
    tr('Reply dealt with'),
  );
}
</script>

<template>
  <!-- It is over: one sentence, and a way to reopen the door -->
  <div v-if="lead.role === 'do_not_contact' || lead.blockedBy.length" class="over">
    <p>
      <b>{{ tr('They don’t want to be contacted any more.') }}</b>
    </p>
    <p v-if="lead.blockedBy.length" class="muted small">{{ lead.blockedBy.join(', ') }}</p>
    <RouterLink to="/settings/do-not-contact" class="link small">{{
      tr('See the “Do not contact” list')
    }}</RouterLink>
  </div>
  <div v-else-if="lead.role === 'converted'" class="over">
    <p>
      <b>{{ wonText(lead) ?? tr('They’re a client: they’ve paid.') }}</b>
    </p>
    <RouterLink :to="`/clients/${lead.id}/sales`" class="link small">{{
      tr('See their sales')
    }}</RouterLink>
  </div>

  <section v-else class="next" :aria-label="tr('What’s next')">
    <template v-if="lead.role === 'not_interested'">
      <div class="over">
        <p>
          <b>{{ tr('They’re not interested.') }}</b>
        </p>
      </div>
      <div class="chips add">
        <button type="button" class="chip" :aria-expanded="again" @click="again = !again">
          <Icon name="undo" :size="15" />{{ tr('Get back in touch') }}
        </button>
      </div>
    </template>

    <template v-else>
      <div v-if="email && asksAnswer" class="answer">
        <p>
          <b>{{
            replies
              ? tr('Your turn to reply.')
              : sequence.stage === 'finished'
                ? tr('All four messages have gone out. Did they reply?')
                : tr('Did they reply?')
          }}</b>
          {{ replies ? tr('You can also note where things stand.') : '' }}
        </p>
        <input
          v-if="!replies"
          v-model="answer"
          type="text"
          maxlength="2000"
          :placeholder="tr('What they said, if you want to remember it')"
          :aria-label="tr('What they said')"
        />
        <div class="chips">
          <button
            v-for="item in answers"
            :key="item.key"
            type="button"
            class="chip"
            :disabled="busy !== null"
            @click="noteAnswer(item.key)"
          >
            {{ item.label }}
          </button>
          <button
            v-if="replies"
            type="button"
            class="chip"
            :disabled="busy !== null"
            @click="settle"
          >
            {{ tr('All sorted') }}
          </button>
          <button
            v-else-if="answering"
            type="button"
            class="btn ghost sm"
            @click="answering = false"
          >
            {{ tr('Cancel') }}
          </button>
        </div>
      </div>

      <!-- The full sequence, for those who want to see it -->
      <div v-if="listing" class="steps">
        <button
          v-for="step in steps"
          :key="step.kind"
          type="button"
          :disabled="!canWrite"
          @click="emit('write', step.kind as EmailKind)"
        >
          <Icon :name="step.sent ? 'check' : 'mail'" :size="15" />
          <span>{{ step.label }}</span>
          <span class="muted small" :class="{ 'danger-text': step.failed }">{{ step.state }}</span>
        </button>
      </div>

      <div v-if="email" class="chips add">
        <button
          v-if="isStarted && !asksAnswer"
          type="button"
          class="chip"
          @click="answering = true"
        >
          <Icon name="message" :size="15" />{{ tr('They replied') }}
        </button>
        <button
          v-if="isStarted || auto"
          type="button"
          class="chip"
          :aria-expanded="listing"
          @click="listing = !listing"
        >
          <Icon name="list" :size="15" />{{
            left ? tr('{left} {left:message|messages} to come', { left }) : tr('The four messages')
          }}
        </button>
        <button
          v-if="sequence.stage === 'stopped' && !replies"
          type="button"
          class="chip"
          :disabled="busy !== null"
          @click="resume"
        >
          <Icon name="refresh" :size="15" />{{ tr('Resume the follow-ups') }}
        </button>
      </div>
    </template>

    <WhenChips
      v-if="again && lead.role === 'not_interested'"
      confirm
      class="dates"
      model-value=""
      :label="tr('When?')"
      @update:model-value="callAgain"
    />
  </section>
</template>

<style scoped>
.over {
  display: grid;
  justify-items: center;
  gap: 4px;
  max-width: 460px;
  margin: 28px auto 12px;
  text-align: center;
}

.next {
  position: relative;
}

.dates {
  padding: 10px 0 4px;
  justify-content: flex-end;
}

.answer {
  display: grid;
  gap: 10px;
  max-width: 560px;
  margin: 20px 0 8px auto;
  padding: 14px 18px 16px;
  border-radius: var(--r-bubble) var(--r-bubble) var(--r-tail);
  box-shadow: inset 0 0 0 1.5px var(--line-strong);
}

.steps {
  display: grid;
  max-width: 420px;
  margin: 4px 0 8px auto;
}

.steps button {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 12px;
  align-items: center;
  min-height: 38px;
  padding: 0 12px;
  border: 0;
  border-radius: 12px;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.steps button:disabled {
  cursor: default;
}

.steps button:not(:disabled):hover {
  background: var(--hover);
}

.add {
  justify-content: flex-end;
  margin-top: 6px;
}

.add .chip {
  min-height: 34px;
  padding: 0 12px;
  background: none;
  color: var(--muted);
  font-size: var(--fs-14);
}

.add .chip:is(:hover, [aria-expanded='true']) {
  background: var(--sunken);
  color: var(--text);
}

@media (max-width: 860px) {
  .add .chip {
    min-height: 40px;
  }

  .answer {
    max-width: none;
  }

  .steps {
    max-width: none;
  }
}
</style>

<script setup lang="ts">
/**
 * Automatic sending, the control room: is it going out, from where, when, and what is waiting for someone. Approval
 * mostly happens from the clients' mailbox; here you approve several at once.
 */
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { RouterLink } from 'vue-router';

import type {
  OutboxReport,
  OutboxResponse,
  OutgoingEmailView,
  SendingSettings,
} from '../../../shared/outbox';
import { tr, trServer } from '../../../shared/i18n';
import { api } from '../../api';
import Icon from '../../components/Icon.vue';
import UiSwitch from '../../components/ui/UiSwitch.vue';
import { confirmAction, toast } from '../../feedback';
import SectionPage from '../../layout/SectionPage.vue';
import { loadLeads } from '../../leads';
import { isAdmin } from '../../session';
import { refreshSummary } from '../../summary';
import { mailboxesState } from '../mailboxes/state';
import { useAction } from '../shared/action';
import { useLoad } from '../shared/load';
import LoadState from '../shared/LoadState.vue';
import EmailList from './EmailList.vue';
import PendingList from './PendingList.vue';
import SendingRules from './SendingRules.vue';
import { sendingState } from './state';
import { clock, departure } from './times';

const { data: outbox, error, load } = useLoad(() => api.get<OutboxResponse>('/outbox'));
const { busy, run } = useAction();

let timer: number | undefined;
onMounted(() => {
  timer = window.setInterval(() => {
    if (!busy.value) void load();
  }, 30_000);
});
onUnmounted(() => window.clearInterval(timer));

const state = computed(() => sendingState(outbox.value!, isAdmin.value, departure));
const boxes = computed(() => mailboxesState(outbox.value!.mailboxes));
const several = computed(() => outbox.value!.mailboxes.length > 1);
/** Scheduled dates no longer hold: everything waits for the end of the pause, of sending or of the mailboxes */
const onHold = computed(
  () => outbox.value!.settings.paused || !outbox.value!.mailboxes.some(({ active }) => active),
);
const failed = computed(() => outbox.value!.recent.filter(({ status }) => status === 'failed'));
const past = computed(() => outbox.value!.recent.filter(({ status }) => status !== 'failed'));
/** An administrator reads them, and changes them, at the bottom of the page */
const hours = computed(() =>
  tr('Monday to Friday, {start} to {end}, Paris time', {
    start: clock(outbox.value!.settings.windowStart),
    end: clock(outbox.value!.settings.windowEnd),
  }),
);
const refusals = ref(new Map<number, string>());

/** The clients' mailbox and the navigation also count what is awaiting approval */
function refreshElsewhere(): void {
  void loadLeads();
  void refreshSummary();
}

/* ---- Approve, remove ------------------------------------------------------------------------------------------------ */
async function approve(emails: OutgoingEmailView[]): Promise<void> {
  if (
    emails.length > 1 &&
    !outbox.value!.settings.dryRun &&
    !(await confirmAction({
      title: tr('Send to {count} clients?', { count: emails.length }),
      message: tr(
        'The first email goes out as soon as possible, then the follow-ups go out on their own until there’s a reply.',
      ),
      confirmLabel: tr('Send all'),
    }))
  )
    return;
  const ids = emails.map(({ id }) => id);
  const report = await run('approve', () => api.post<OutboxReport>('/outbox/approve', { ids }));
  if (!report) return;
  refusals.value = new Map(report.skipped.map(({ id, reason }) => [id, reason]));
  await load();
  refreshElsewhere();
  if (report.skipped.length)
    toast(
      tr('{count} not approved: the reason is under the name.', {
        count: report.skipped.length,
      }),
      'danger',
    );
  if (report.done.length) sayApproved(emails.filter(({ id }) => report.done.includes(id)));
}

function approvedText(emails: OutgoingEmailView[]): string {
  const { settings, scheduled } = outbox.value!;
  if (settings.dryRun) return tr('Approved as a test: nothing will really go out.');
  if (settings.paused) return tr('Approved. It will go out when the pause ends.');
  if (emails.length > 1)
    return tr('Emails approved for {count} clients.', { count: emails.length });
  const at = scheduled.find(({ id }) => id === emails[0]?.id)?.scheduledFor;
  return at ? tr('Approved. Going out {when}.', { when: departure(at) }) : tr('Approved');
}

function sayApproved(emails: OutgoingEmailView[]): void {
  const [email, ...others] = emails;
  const undo = { label: tr('Cancel'), run: () => void remove(email!, { andPutBack: true }) };
  toast(approvedText(emails), 'ok', undefined, others.length ? undefined : undo);
}

/** Removing can be undone: the texts stay chosen for this client, they can be put back for approval */
async function remove(
  { id, leadId, leadName }: OutgoingEmailView,
  { andPutBack = false } = {},
): Promise<void> {
  const next = await run('remove', () => api.post<OutboxResponse>(`/outbox/emails/${id}/cancel`));
  if (!next) return;
  if (andPutBack) return putBack(leadId);
  outbox.value = next;
  refreshElsewhere();
  toast(tr('Nothing will go out to {name}.', { name: leadName }), 'ok', undefined, {
    label: tr('Cancel'),
    run: () => void putBack(leadId),
  });
}

async function putBack(leadId: number): Promise<void> {
  const report = await run('put-back', () =>
    api.post<OutboxReport>('/outbox/enqueue', { ids: [leadId] }),
  );
  const refused = report?.skipped[0];
  if (refused) toast(trServer(refused.reason), 'danger');
  await load();
  refreshElsewhere();
}

/* ---- Stop, retry ------------------------------------------------------------------------------------------------------ */
async function stop({ id, leadName }: OutgoingEmailView): Promise<void> {
  const ok = await confirmAction({
    title: tr('Stop writing to {name}?', { name: leadName }),
    message: tr('The remaining emails won’t go out.'),
    confirmLabel: tr('Stop'),
    danger: true,
  });
  if (!ok) return;
  const next = await run('stop', () => api.post<OutboxResponse>(`/outbox/emails/${id}/cancel`));
  if (!next) return;
  outbox.value = next;
  refreshElsewhere();
  toast(tr('Stopped'));
}

async function retry({ id }: OutgoingEmailView): Promise<void> {
  const next = await run('retry', () => api.post<OutboxResponse>(`/outbox/emails/${id}/retry`));
  if (!next) return;
  outbox.value = next;
  refreshElsewhere();
  const at = next.scheduled.find((email) => email.id === id)?.scheduledFor;
  toast(at ? tr('Trying again {when}.', { when: departure(at) }) : tr('Noted'));
}

/* ---- Settings --------------------------------------------------------------------------------------------------------- */
async function save(fields: Partial<SendingSettings>): Promise<void> {
  outbox.value = await api.put<OutboxResponse>('/outbox/settings', fields);
  void refreshSummary();
}
/** A sent e-mail cannot be recalled: those delayed by the pause go out within a minute, we say so beforehand */
async function setSending(on: boolean): Promise<void> {
  const late = outbox.value!.scheduled.filter(
    ({ dryRun, scheduledFor }) => !dryRun && !!scheduledFor && new Date(scheduledFor) <= new Date(),
  );
  if (
    on &&
    late.length &&
    !(await confirmAction({
      title: tr('Resume sending?'),
      message: tr(
        '{count} overdue {count:email goes out as soon as possible|emails go out as soon as possible, one after the other}.',
        { count: late.length },
      ),
      confirmLabel: tr('Resume sending'),
    }))
  )
    return;
  const saved = await run('pause', () => save({ paused: !on }).then(() => true));
  if (saved) toast(on ? tr('Sending again') : tr('Paused'));
}
async function setDryRun(on: boolean): Promise<void> {
  const saved = await run('dry-run', () => save({ dryRun: on }).then(() => true));
  if (saved) toast(on ? tr('Test mode is on') : tr('From now on, emails really go out'));
}
</script>

<template>
  <SectionPage
    :title="tr('Automatic sending')"
    :text="
      tr(
        'You approve, the first email goes out, then the follow-ups go out on their own until there’s a reply.',
      )
    "
  >
    <LoadState :ready="!!outbox" :error="error" @retry="load">
      <template v-if="outbox">
        <div class="cells">
          <div class="cell state">
            <div class="label">
              <strong>{{ state.title }}</strong>
              <small>{{ state.text }}</small>
            </div>
            <RouterLink v-if="state.fix" class="btn" :to="state.fix.to">{{
              state.fix.label
            }}</RouterLink>
            <UiSwitch
              v-else-if="isAdmin"
              :model-value="!outbox.settings.paused"
              :aria-label="tr('Automatic sending')"
              @update:model-value="setSending"
            />
          </div>
          <component
            :is="isAdmin ? RouterLink : 'div'"
            v-if="outbox.mailboxes.length"
            v-bind="isAdmin ? { to: '/settings/mailboxes' } : {}"
            class="cell"
          >
            <span class="label">
              {{ boxes.title }}
              <small :class="{ broken: boxes.broken }">{{ boxes.text }}</small>
            </span>
            <Icon v-if="isAdmin" name="chevronRight" :size="18" />
          </component>
          <div v-if="!isAdmin" class="cell">
            <div class="label">
              {{ tr('When emails go out') }}
              <small>{{ hours }}</small>
            </div>
          </div>
        </div>

        <PendingList
          v-if="outbox.pending.length"
          :emails="outbox.pending"
          :refusals="refusals"
          :ready="state.ready"
          :busy="!!busy"
          @approve="approve"
          @remove="remove($event)"
        />

        <EmailList
          v-if="failed.length"
          v-slot="{ email }"
          :title="tr('Not sent')"
          :emails="failed"
          :from="several"
        >
          <button type="button" class="btn" :disabled="!!busy" @click="retry(email)">
            {{ tr('Try again') }}
          </button>
        </EmailList>

        <EmailList
          v-if="outbox.scheduled.length"
          v-slot="{ email }"
          :title="onHold ? tr('Scheduled after the pause') : tr('Coming up')"
          :emails="outbox.scheduled"
          :from="several"
        >
          <button
            v-if="email.status === 'scheduled'"
            type="button"
            class="btn ghost"
            :disabled="!!busy"
            @click="stop(email)"
          >
            {{ tr('Stop') }}
          </button>
        </EmailList>

        <EmailList v-if="past.length" :title="tr('Latest emails')" :emails="past" :from="several" />

        <SendingRules
          v-if="isAdmin"
          :settings="outbox.settings"
          :hours="hours"
          :save="save"
          @dry-run="setDryRun"
        />
      </template>
    </LoadState>
  </SectionPage>
</template>

<style scoped>
.state strong {
  font-size: var(--fs-16);
}

.broken {
  color: var(--danger);
}
</style>

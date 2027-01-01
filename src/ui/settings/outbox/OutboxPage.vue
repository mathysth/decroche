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
  tr('Du lundi au vendredi, de {start} à {end}, heure de Paris', {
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
      title: tr('Envoyer à {count} clients ?', { count: emails.length }),
      message: tr(
        'Le premier e-mail part dès que possible, puis les relances suivent toutes seules, jusqu’à une réponse.',
      ),
      confirmLabel: tr('Tout envoyer'),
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
      tr('{count} pas {count:validé|validés} : la raison est écrite sous le nom.', {
        count: report.skipped.length,
      }),
      'danger',
    );
  if (report.done.length) sayApproved(emails.filter(({ id }) => report.done.includes(id)));
}

function approvedText(emails: OutgoingEmailView[]): string {
  const { settings, scheduled } = outbox.value!;
  if (settings.dryRun) return tr('Validé, en essai : rien ne partira vraiment.');
  if (settings.paused) return tr('Validé. Ça partira à la fin de la pause.');
  if (emails.length > 1) return tr('{count} clients validés.', { count: emails.length });
  const at = scheduled.find(({ id }) => id === emails[0]?.id)?.scheduledFor;
  return at ? tr('Validé. Départ {when}.', { when: departure(at) }) : tr('Validé');
}

function sayApproved(emails: OutgoingEmailView[]): void {
  const [email, ...others] = emails;
  const undo = { label: tr('Annuler'), run: () => void remove(email!, { andPutBack: true }) };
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
  toast(tr('Rien ne partira pour {name}.', { name: leadName }), 'ok', undefined, {
    label: tr('Annuler'),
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
    title: tr('Arrêter d’écrire à {name} ?', { name: leadName }),
    message: tr('Les e-mails qui restent ne partiront pas.'),
    confirmLabel: tr('Arrêter'),
    danger: true,
  });
  if (!ok) return;
  const next = await run('stop', () => api.post<OutboxResponse>(`/outbox/emails/${id}/cancel`));
  if (!next) return;
  outbox.value = next;
  refreshElsewhere();
  toast(tr('Arrêté'));
}

async function retry({ id }: OutgoingEmailView): Promise<void> {
  const next = await run('retry', () => api.post<OutboxResponse>(`/outbox/emails/${id}/retry`));
  if (!next) return;
  outbox.value = next;
  refreshElsewhere();
  const at = next.scheduled.find((email) => email.id === id)?.scheduledFor;
  toast(at ? tr('Nouvel essai {when}.', { when: departure(at) }) : tr('C’est noté'));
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
      title: tr('Reprendre les envois ?'),
      message: tr(
        '{count} {count:e-mail en retard part dès que possible|e-mails en retard partent dès que possible, l’un après l’autre}.',
        { count: late.length },
      ),
      confirmLabel: tr('Reprendre les envois'),
    }))
  )
    return;
  const saved = await run('pause', () => save({ paused: !on }).then(() => true));
  if (saved) toast(on ? tr('C’est reparti') : tr('C’est en pause'));
}
async function setDryRun(on: boolean): Promise<void> {
  const saved = await run('dry-run', () => save({ dryRun: on }).then(() => true));
  if (saved) toast(on ? tr('C’est en mode essai') : tr('Maintenant, ça part pour de vrai'));
}
</script>

<template>
  <SectionPage
    :title="tr('Envois automatiques')"
    :text="
      tr(
        'Tu valides, le premier e-mail part, puis les relances suivent toutes seules jusqu’à une réponse.',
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
              :aria-label="tr('Envois automatiques')"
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
              {{ tr('Quand ça part') }}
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
          :title="tr('Pas partis')"
          :emails="failed"
          :from="several"
        >
          <button type="button" class="btn" :disabled="!!busy" @click="retry(email)">
            {{ tr('Réessayer') }}
          </button>
        </EmailList>

        <EmailList
          v-if="outbox.scheduled.length"
          v-slot="{ email }"
          :title="onHold ? tr('Prévus après la pause') : tr('Bientôt')"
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
            {{ tr('Arrêter') }}
          </button>
        </EmailList>

        <EmailList
          v-if="past.length"
          :title="tr('Derniers e-mails')"
          :emails="past"
          :from="several"
        />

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

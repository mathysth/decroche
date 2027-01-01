<script setup lang="ts">
/** A sending mailbox: does it work, then its few settings. Its password is never displayed. */
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import {
  MAILBOX_PROVIDERS,
  type MailboxTestResult,
  type OutboxResponse,
} from '../../../shared/outbox';
import { tr } from '../../../shared/i18n';
import { api } from '../../api';
import { ago, momentInText } from '../../clients/words';
import FormDialog from '../../components/FormDialog.vue';
import Icon from '../../components/Icon.vue';
import UiField from '../../components/UiField.vue';
import UiCheckbox from '../../components/ui/UiCheckbox.vue';
import UiSwitch from '../../components/ui/UiSwitch.vue';
import { confirmAction, toast } from '../../feedback';
import { formatDate } from '../../format';
import SectionPage from '../../layout/SectionPage.vue';
import { refreshSummary } from '../../summary';
import { useAction } from '../shared/action';
import InputCell from '../shared/InputCell.vue';
import { useLoad } from '../shared/load';
import LoadState from '../shared/LoadState.vue';
import { wholeNumber } from '../shared/numbers';
import AppPasswordField from './AppPasswordField.vue';
import SignatureField from './SignatureField.vue';
import { mailboxState } from './state';
import { askTestEmail, sendTestEmail, type TestEmail } from './test-email';
import TestEmailOpens from './TestEmailOpens.vue';
import TestResult from './TestResult.vue';

const id = Number(useRoute().params.id);
const router = useRouter();
const url = `/outbox/mailboxes/${id}`;

const { data: outbox, error, load } = useLoad(() => api.get<OutboxResponse>('/outbox'));
const { busy, run } = useAction();
const box = computed(() => outbox.value?.mailboxes.find((item) => item.id === id) ?? null);
const title = computed(() => box.value?.address ?? tr('Sending mailbox'));
const state = computed(() => box.value && mailboxState(box.value));

async function patch(fields: {
  displayName?: string;
  dailyCap?: number;
  active?: boolean;
  appPassword?: string;
}): Promise<void> {
  outbox.value = await api.patch<OutboxResponse>(url, fields);
}

async function setActive(active: boolean): Promise<void> {
  const saved = await run('active', () => patch({ active }).then(() => true));
  if (saved) toast(active ? tr('It’s sending again') : tr('It’s paused'));
  void refreshSummary();
}

async function setPreferred(preferred: boolean): Promise<void> {
  const next = await run('preferred', () =>
    api.put<OutboxResponse>(`${url}/preferred`, { preferred }),
  );
  if (!next) return;
  outbox.value = next;
  toast(
    preferred
      ? tr('Your emails now leave from this address')
      : tr('You no longer have a default address'),
  );
}

async function rename(displayName: string): Promise<void> {
  if (!displayName) throw new Error(tr('Enter a name.'));
  await patch({ displayName });
}

/* ---- Tests ------------------------------------------------------------------------------------------------------------ */
const result = ref<MailboxTestResult | null>(null);
const works = computed(() => !!result.value?.smtp.ok && !!result.value.imap.ok);

async function test(): Promise<void> {
  result.value = null;
  result.value = await run('test', () => api.post<MailboxTestResult>(`${url}/test`));
  await load();
}

const testEmail = ref<TestEmail | null>(null);
async function sendToMe(): Promise<void> {
  const to = await askTestEmail();
  if (!to) return;
  testEmail.value = (await run('test-email', () => sendTestEmail(id, to))) ?? testEmail.value;
}

/* ---- Password ----------------------------------------------------------------------------------------------------------- */
const changingPassword = ref(false);
const password = ref('');

/** The typed password does not stay in memory once the input dialog is closed */
function closePassword(): void {
  changingPassword.value = false;
  password.value = '';
}

/** A new password is checked right away */
async function savePassword(): Promise<void> {
  await patch({ appPassword: password.value });
  closePassword();
  toast(tr('Password changed'));
  void test();
}

/* ---- Aliases ------------------------------------------------------------------------------------------------------------- */
const aliases = computed(
  () => outbox.value?.mailboxes.filter(({ login }) => login === box.value?.address) ?? [],
);
const alias = ref<{ address: string; displayName: string; preferred: boolean } | null>(null);

async function addAlias(): Promise<void> {
  outbox.value = await api.post<OutboxResponse>(`${url}/aliases`, alias.value!);
  alias.value = null;
  void refreshSummary();
  toast(tr('Alias added. Open it and send yourself a test email.'));
}

/* ---- Delete -------------------------------------------------------------------------------------------------------------- */
async function remove(): Promise<void> {
  // Each client in progress has only one e-mail scheduled: the next one
  const waiting = outbox.value!.scheduled.filter(({ mailbox }) => mailbox?.id === id).length;
  const ok = await confirmAction({
    title: tr('Delete {address}?', { address: box.value!.address }),
    message: waiting
      ? tr(
          '{count} {count:client|clients} won’t get the rest of their emails. Replies to this address won’t be read any more either.',
          { count: waiting },
        )
      : tr(
          'You won’t be able to write from this address any more, or read the replies that arrive there.',
        ),
    confirmLabel: tr('Delete'),
    danger: true,
  });
  if (!ok || !(await run('remove', () => api.delete<OutboxResponse>(url)))) return;
  void refreshSummary();
  toast(tr('Deleted'));
  await router.replace('/settings/mailboxes');
}
</script>

<template>
  <SectionPage :title="title" :back="{ to: '/settings/mailboxes', label: tr('Sending mailboxes') }">
    <template #title>
      <h1 class="address">{{ title }}</h1>
    </template>

    <LoadState :ready="!!outbox" :error="error" @retry="load">
      <p v-if="!box" class="muted">{{ tr('This mailbox no longer exists.') }}</p>
      <template v-else>
        <div class="cells">
          <div class="cell">
            <div class="label">
              {{ tr('In use') }}
              <small :class="{ broken: state?.broken }">{{ state?.text }}</small>
              <small v-if="box.active && box.scheduledToday">{{
                tr('{count} more due today', { count: box.scheduledToday })
              }}</small>
              <small v-if="box.lastPoll?.ok">{{
                tr('Replies read {when}', { when: momentInText(box.lastPoll.at) })
              }}</small>
            </div>
            <UiSwitch
              :model-value="box.active"
              :aria-label="tr('In use')"
              @update:model-value="setActive"
            />
          </div>
          <div class="cell">
            <div class="label">
              {{ tr('My default address') }}
              <small>{{
                tr('All your emails leave from here, unless you choose another one')
              }}</small>
            </div>
            <UiSwitch
              :model-value="box.preferred"
              :disabled="!!busy"
              :aria-label="tr('My default address')"
              @update:model-value="setPreferred"
            />
          </div>
          <div class="cell test">
            <div class="label">
              {{ tr('Check that it works') }}
              <small>{{
                tr('A {provider} mailbox', { provider: MAILBOX_PROVIDERS[box.provider].label })
              }}</small>
              <small v-if="box.login">{{
                tr('Alias: signs in with {address}', { address: box.login })
              }}</small>
              <small v-if="!result && box.lastCheck">{{
                box.lastCheck.ok
                  ? tr('Everything worked {when}', { when: ago(box.lastCheck.at) })
                  : tr('Failed {when}', { when: ago(box.lastCheck.at) })
              }}</small>
            </div>
            <button type="button" class="btn" :disabled="!!busy" @click="test">
              {{ busy === 'test' ? tr('Testing…') : tr('Test') }}
            </button>
            <div v-if="result" class="result">
              <TestResult :result="result" />
              <p v-if="works && !box.active" class="muted">
                {{ tr('It’s still paused: put it back in use just above.') }}
              </p>
            </div>
          </div>
          <div class="cell test">
            <div class="label">
              {{ tr('Send yourself a test email') }}
              <small>{{ tr('To see if it arrives, under what name, and try the tracking') }}</small>
            </div>
            <button type="button" class="btn" :disabled="!!busy" @click="sendToMe">
              {{ busy === 'test-email' ? tr('Sending…') : tr('Send') }}
            </button>
            <TestEmailOpens
              v-if="testEmail"
              :key="testEmail.messageId"
              class="result"
              :email="testEmail"
            />
          </div>
        </div>

        <h2 class="section-title">{{ tr('Mailbox settings') }}</h2>
        <div class="cells">
          <InputCell
            :label="tr('Display name')"
            :hint="tr('The sender your clients see')"
            :value="box.displayName"
            inputmode="text"
            :maxlength="120"
            wide
            :save="rename"
          />
          <InputCell
            :label="tr('Maximum emails per day')"
            :hint="
              box.capToday < box.dailyCap
                ? tr('{count} today: a new mailbox starts gently', {
                    count: box.capToday,
                  })
                : undefined
            "
            :value="String(box.dailyCap)"
            :save="(text) => patch({ dailyCap: wholeNumber(text, 1, 100) })"
          />
          <div class="cell">
            <div class="label">
              {{ tr('Password') }}
              <small>{{
                tr('Changed on {date}', { date: formatDate(box.passwordUpdatedAt) })
              }}</small>
            </div>
            <button type="button" class="btn" @click="changingPassword = true">
              {{ tr('Change') }}
            </button>
          </div>
        </div>

        <template v-if="!box.login">
          <h2 class="section-title">{{ tr('Aliases') }}</h2>
          <div class="cells">
            <RouterLink
              v-for="item in aliases"
              :key="item.id"
              class="cell"
              :to="`/settings/mailboxes/${item.id}`"
            >
              <span class="label address">{{ item.address }}</span>
              <Icon name="chevronRight" :size="18" />
            </RouterLink>
            <div class="cell">
              <div class="label">
                {{ tr('Write from another address of this mailbox') }}
                <small>{{ tr('Same password, replies arrive in the same place') }}</small>
              </div>
              <button
                type="button"
                class="btn"
                @click="alias = { address: '', displayName: box.displayName, preferred: true }"
              >
                {{ tr('Add an alias') }}
              </button>
            </div>
          </div>
        </template>

        <h2 class="section-title">{{ tr('Signature') }}</h2>
        <div class="cells">
          <SignatureField :mailbox-id="id" />
        </div>

        <div class="cells remove">
          <button type="button" class="cell" :disabled="!!busy" @click="remove">
            <span class="label danger-text">{{ tr('Delete this mailbox') }}</span>
          </button>
        </div>
      </template>
    </LoadState>

    <FormDialog
      v-if="alias"
      :title="tr('Add an alias')"
      :hint="
        tr('It must already exist at {provider}.', {
          provider: MAILBOX_PROVIDERS[box!.provider].label,
        })
      "
      :submit-label="tr('Add')"
      :disabled="!alias.address || !alias.displayName"
      :submit="addAlias"
      @close="alias = null"
    >
      <UiField :label="tr('Email address')">
        <input
          v-model.trim="alias.address"
          type="email"
          maxlength="254"
          autocomplete="off"
          required
        />
      </UiField>
      <UiField :label="tr('Display name')" :hint="tr('The sender your clients see')">
        <input v-model.trim="alias.displayName" maxlength="120" autocomplete="off" required />
      </UiField>
      <UiCheckbox v-model="alias.preferred">{{ tr('Make it my default address') }}</UiCheckbox>
    </FormDialog>

    <FormDialog
      v-if="changingPassword"
      :title="tr('Change the password')"
      :submit-label="tr('Change and test')"
      :disabled="!password.trim()"
      :submit="savePassword"
      @close="closePassword"
    >
      <AppPasswordField v-model="password" :provider="box!.provider" />
    </FormDialog>
  </SectionPage>
</template>

<style scoped>
.address {
  overflow-wrap: anywhere;
}

.label .broken {
  color: var(--danger);
}

.test {
  flex-wrap: wrap;
}

.result {
  flex-basis: 100%;
}

.remove {
  margin-top: var(--s8);
}
</style>

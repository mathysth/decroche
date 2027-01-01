<script setup lang="ts">
/**
 * Add a mailbox, step by step: the address, its password, then the test. It waits paused until a test succeeds,
 * otherwise the next e-mails would leave from a mailbox that does not work.
 */
import { computed, nextTick, reactive, ref } from 'vue';

import {
  MAILBOX_PROVIDERS,
  type MailboxProvider,
  type MailboxTestResult,
  type OutboxResponse,
} from '../../../shared/outbox';
import { tr } from '../../../shared/i18n';
import { api, errorMessage } from '../../api';
import Icon from '../../components/Icon.vue';
import UiField from '../../components/UiField.vue';
import UiCheckbox from '../../components/ui/UiCheckbox.vue';
import UiSelect from '../../components/ui/UiSelect.vue';
import SectionPage from '../../layout/SectionPage.vue';
import { loadEnabledModules } from '../../modules/registry';
import { me } from '../../session';
import { refreshSummary } from '../../summary';
import { useAction } from '../shared/action';
import { useUnsaved } from '../../unsaved';
import AppPasswordField from './AppPasswordField.vue';
import { askTestEmail, sendTestEmail, type TestEmail } from './test-email';
import TestEmailOpens from './TestEmailOpens.vue';
import TestResult from './TestResult.vue';

type Step = 'address' | 'password' | 'test';
const step = ref<Step>('address');
const form = reactive({
  provider: 'hostinger' as MailboxProvider,
  address: '',
  isAlias: false,
  login: '',
  displayName: me.value?.name ?? '',
  appPassword: '',
});

/** Filled in as soon as the mailbox exists: its password is then corrected instead of creating another one */
const boxId = ref<number | null>(null);
const result = ref<MailboxTestResult | null>(null);
const error = ref('');
const saving = ref(false);
const works = computed(() => !!result.value?.smtp.ok && !!result.value.imap.ok);
const { busy, run } = useAction();
// Google shows this password only once: if lost, you have to create a new one
useUnsaved(() => !!form.appPassword);

const providers = Object.entries(MAILBOX_PROVIDERS).map(([value, { label }]) => ({
  value: value as MailboxProvider,
  label,
}));

const page = ref<HTMLElement | null>(null);
async function goTo(next: Step): Promise<void> {
  step.value = next;
  await nextTick();
  page.value?.querySelector<HTMLElement>('input')?.focus();
}

async function saveMailbox(): Promise<void> {
  const { provider, address, isAlias, login, displayName, appPassword } = form;
  if (boxId.value) await api.patch(`/outbox/mailboxes/${boxId.value}`, { appPassword });
  else {
    const { mailboxes } = await api.post<OutboxResponse>('/outbox/mailboxes', {
      provider,
      address,
      login: isAlias ? login : null,
      displayName,
      appPassword,
      dailyCap: null,
    });
    const added = mailboxes.find((box) => box.address === address.toLowerCase());
    boxId.value = added?.id ?? Math.max(...mailboxes.map(({ id }) => id));
    // The server adds it as active: an e-mail could leave from it before the test ends
    await api.patch(`/outbox/mailboxes/${boxId.value}`, { active: false });
  }
  form.appPassword = '';
}

async function addAndTest(): Promise<void> {
  saving.value = true;
  error.value = '';
  try {
    await saveMailbox();
  } catch (e) {
    error.value = errorMessage(e);
    return;
  } finally {
    saving.value = false;
  }
  step.value = 'test';
  await test();
}

async function test(): Promise<void> {
  result.value = null;
  result.value = await run('test', async () => {
    const tested = await api.post<MailboxTestResult>(`/outbox/mailboxes/${boxId.value}/test`);
    if (tested.smtp.ok && tested.imap.ok)
      await api.patch(`/outbox/mailboxes/${boxId.value}`, { active: true });
    // Its inbox appears in the menu
    void loadEnabledModules().catch(() => undefined);
    return tested;
  });
  void refreshSummary();
}

const testEmail = ref<TestEmail | null>(null);
async function sendToMe(): Promise<void> {
  const to = await askTestEmail();
  if (!to) return;
  testEmail.value =
    (await run('test-email', () => sendTestEmail(boxId.value!, to))) ?? testEmail.value;
}

/** A mailbox address cannot be corrected: we remove the one just added */
async function startOver(): Promise<void> {
  if (boxId.value) {
    const removed = await run('remove', () => api.delete(`/outbox/mailboxes/${boxId.value}`));
    if (removed === null) return;
  }
  boxId.value = null;
  result.value = null;
  error.value = '';
  await goTo('address');
}
</script>

<template>
  <SectionPage
    :title="tr('Add a mailbox')"
    :back="{ to: '/settings/mailboxes', label: tr('Sending mailboxes') }"
  >
    <ol ref="page" class="cells">
      <li class="cell column">
        <div class="head">
          <h2 class="section-title">{{ tr('The address') }}</h2>
          <template v-if="step !== 'address'">
            <span class="muted done">{{ form.address }}</span>
            <button
              v-if="!works"
              type="button"
              class="btn sm"
              :disabled="saving || !!busy"
              :aria-label="tr('Change the address')"
              @click="startOver"
            >
              {{ tr('Change') }}
            </button>
          </template>
        </div>
        <form v-if="step === 'address'" class="stack" @submit.prevent="goTo('password')">
          <UiField :label="tr('Mailbox provider')" group>
            <UiSelect
              v-model="form.provider"
              :options="providers"
              :aria-label="tr('Mailbox provider')"
            />
          </UiField>
          <UiField :label="tr('Email address')">
            <input
              v-model.trim="form.address"
              type="email"
              maxlength="254"
              autocomplete="off"
              required
            />
          </UiField>
          <UiCheckbox v-model="form.isAlias">{{ tr('This is an alias') }}</UiCheckbox>
          <UiField
            v-if="form.isAlias"
            :label="tr('Sign-in address')"
            :hint="tr('The real mailbox, the one whose password you will type')"
          >
            <input
              v-model.trim="form.login"
              type="email"
              maxlength="254"
              autocomplete="off"
              required
            />
          </UiField>
          <UiField :label="tr('Display name')" :hint="tr('The sender your clients see')">
            <input v-model.trim="form.displayName" maxlength="120" autocomplete="off" required />
          </UiField>
          <button type="submit" class="btn primary">{{ tr('Continue') }}</button>
        </form>
      </li>

      <li class="cell column">
        <h2 class="section-title" :class="{ muted: step === 'address' }">
          {{ tr('Its password') }}
        </h2>
        <form
          v-if="step === 'password' || (step === 'test' && result && !works)"
          class="stack"
          @submit.prevent="addAndTest"
        >
          <p v-if="form.isAlias" class="muted">
            {{ tr('The one for {address}', { address: form.login }) }}
          </p>
          <AppPasswordField v-model="form.appPassword" :provider="form.provider" />
          <p v-if="error" class="danger-text" role="alert">{{ error }}</p>
          <button type="submit" class="btn primary" :disabled="saving">
            {{ boxId ? tr('Change and test') : tr('Add and test') }}
          </button>
        </form>
      </li>

      <li class="cell column">
        <h2 class="section-title" :class="{ muted: step !== 'test' }">{{ tr('The test') }}</h2>
        <template v-if="step === 'test'">
          <p v-if="busy === 'test'" role="status">
            {{ tr('Trying to send, then to read. A few seconds…') }}
          </p>
          <TestResult v-if="result" :result="result" />
          <p v-if="!works && busy !== 'test'" class="muted">
            {{ tr('The mailbox is added. It stays paused until the test passes.') }}
          </p>
          <p v-if="works" class="muted">
            {{
              form.isAlias
                ? tr('It is active. Send yourself an email to check that the alias is accepted.')
                : tr('It’s now in use.')
            }}
          </p>
          <button
            v-if="!works && busy !== 'test'"
            type="button"
            class="btn"
            :class="{ primary: !result }"
            @click="test"
          >
            {{ tr('Test again') }}
          </button>
          <TestEmailOpens v-if="testEmail" :key="testEmail.messageId" :email="testEmail" />
          <div v-if="works" class="row">
            <RouterLink class="btn primary" to="/settings/mailboxes">
              <Icon name="check" :size="18" />{{ tr('Finish') }}
            </RouterLink>
            <button type="button" class="btn" :disabled="!!busy" @click="sendToMe">
              {{ tr('Send me an email to see') }}
            </button>
            <RouterLink class="btn" :to="`/settings/mailboxes/${boxId}`">
              {{ tr('Add my signature') }}
            </RouterLink>
          </div>
        </template>
      </li>
    </ol>
  </SectionPage>
</template>

<style scoped>
.section-title {
  margin: 0;
}

.section-title.muted {
  font-weight: 500;
}

.head {
  display: flex;
  align-items: center;
  gap: var(--s4);
}

.done {
  flex: 1;
  min-width: 0;
  text-align: right;
  overflow-wrap: anywhere;
}

.stack {
  align-items: stretch;
  gap: var(--s4);
  max-width: 460px;
}

.stack > .btn {
  align-self: flex-start;
}
</style>

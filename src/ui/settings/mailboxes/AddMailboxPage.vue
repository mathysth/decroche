<script setup lang="ts">
/**
 * Ajouter une boîte, pas à pas : l'adresse, son mot de passe, puis le test. Elle attend en pause jusqu'à un
 * test réussi, sinon les prochains e-mails partiraient d'une boîte qui ne marche pas.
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

/** Renseigné dès que la boîte existe : on corrige alors son mot de passe au lieu d'en créer une autre */
const boxId = ref<number | null>(null);
const result = ref<MailboxTestResult | null>(null);
const error = ref('');
const saving = ref(false);
const works = computed(() => !!result.value?.smtp.ok && !!result.value.imap.ok);
const { busy, run } = useAction();
// Google ne montre ce mot de passe qu'une fois : perdu, il faut en refaire un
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
    // Le serveur l'ajoute en service : un e-mail pourrait partir d'elle avant la fin du test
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
    // Sa boîte de réception apparaît dans le menu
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

/** L'adresse d'une boîte ne se corrige pas : on enlève celle qu'on vient d'ajouter */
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
    :title="tr('Ajouter une boîte')"
    :back="{ to: '/settings/mailboxes', label: tr('Boîtes d’envoi') }"
  >
    <ol ref="page" class="cells">
      <li class="cell column">
        <div class="head">
          <h2 class="section-title">{{ tr('L’adresse') }}</h2>
          <template v-if="step !== 'address'">
            <span class="muted done">{{ form.address }}</span>
            <button
              v-if="!works"
              type="button"
              class="btn sm"
              :disabled="saving || !!busy"
              :aria-label="tr('Changer l’adresse')"
              @click="startOver"
            >
              {{ tr('Changer') }}
            </button>
          </template>
        </div>
        <form v-if="step === 'address'" class="stack" @submit.prevent="goTo('password')">
          <UiField :label="tr('Chez qui est cette boîte')" group>
            <UiSelect
              v-model="form.provider"
              :options="providers"
              :aria-label="tr('Chez qui est cette boîte')"
            />
          </UiField>
          <UiField :label="tr('Adresse e-mail')">
            <input
              v-model.trim="form.address"
              type="email"
              maxlength="254"
              autocomplete="off"
              required
            />
          </UiField>
          <UiCheckbox v-model="form.isAlias">{{ tr('C’est un alias') }}</UiCheckbox>
          <UiField
            v-if="form.isAlias"
            :label="tr('Adresse de connexion')"
            :hint="tr('La vraie boîte, celle dont tu tapes le mot de passe')"
          >
            <input
              v-model.trim="form.login"
              type="email"
              maxlength="254"
              autocomplete="off"
              required
            />
          </UiField>
          <UiField :label="tr('Nom affiché')" :hint="tr('L’expéditeur que voient tes clients')">
            <input v-model.trim="form.displayName" maxlength="120" autocomplete="off" required />
          </UiField>
          <button type="submit" class="btn primary">{{ tr('Continuer') }}</button>
        </form>
      </li>

      <li class="cell column">
        <h2 class="section-title" :class="{ muted: step === 'address' }">
          {{ tr('Son mot de passe') }}
        </h2>
        <form
          v-if="step === 'password' || (step === 'test' && result && !works)"
          class="stack"
          @submit.prevent="addAndTest"
        >
          <p v-if="form.isAlias" class="muted">
            {{ tr('Celui de {address}', { address: form.login }) }}
          </p>
          <AppPasswordField v-model="form.appPassword" :provider="form.provider" />
          <p v-if="error" class="danger-text" role="alert">{{ error }}</p>
          <button type="submit" class="btn primary" :disabled="saving">
            {{ boxId ? tr('Changer et tester') : tr('Ajouter et tester') }}
          </button>
        </form>
      </li>

      <li class="cell column">
        <h2 class="section-title" :class="{ muted: step !== 'test' }">{{ tr('Le test') }}</h2>
        <template v-if="step === 'test'">
          <p v-if="busy === 'test'" role="status">
            {{ tr('On essaie d’envoyer, puis de lire. Quelques secondes…') }}
          </p>
          <TestResult v-if="result" :result="result" />
          <p v-if="!works && busy !== 'test'" class="muted">
            {{ tr('La boîte est ajoutée. Elle reste en pause tant que le test n’a pas réussi.') }}
          </p>
          <p v-if="works" class="muted">
            {{
              form.isAlias
                ? tr(
                    'Elle est en service. Envoie-toi un e-mail pour vérifier que l’alias est accepté.',
                  )
                : tr('Elle est en service.')
            }}
          </p>
          <button
            v-if="!works && busy !== 'test'"
            type="button"
            class="btn"
            :class="{ primary: !result }"
            @click="test"
          >
            {{ tr('Refaire le test') }}
          </button>
          <TestEmailOpens v-if="testEmail" :key="testEmail.messageId" :email="testEmail" />
          <div v-if="works" class="row">
            <RouterLink class="btn primary" to="/settings/mailboxes">
              <Icon name="check" :size="18" />{{ tr('Terminer') }}
            </RouterLink>
            <button type="button" class="btn" :disabled="!!busy" @click="sendToMe">
              {{ tr('M’envoyer un e-mail pour voir') }}
            </button>
            <RouterLink class="btn" :to="`/settings/mailboxes/${boxId}`">
              {{ tr('Ajouter ma signature') }}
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

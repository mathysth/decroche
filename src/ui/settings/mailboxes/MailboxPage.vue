<script setup lang="ts">
/** Une boîte d'envoi : est-ce qu'elle marche, puis ses quelques réglages. Son mot de passe ne s'affiche jamais. */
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
const title = computed(() => box.value?.address ?? tr('Boîte d’envoi'));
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
  if (saved) toast(active ? tr('Elle envoie de nouveau') : tr('Elle est en pause'));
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
      ? tr('Tes e-mails partent maintenant de cette adresse')
      : tr('Tu n’as plus d’adresse par défaut'),
  );
}

async function rename(displayName: string): Promise<void> {
  if (!displayName) throw new Error(tr('Il faut un nom.'));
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

/* ---- Mot de passe ------------------------------------------------------------------------------------------------------- */
const changingPassword = ref(false);
const password = ref('');

/** Le mot de passe tapé ne reste pas en mémoire une fois la boîte de saisie fermée */
function closePassword(): void {
  changingPassword.value = false;
  password.value = '';
}

/** Un nouveau mot de passe se vérifie tout de suite */
async function savePassword(): Promise<void> {
  await patch({ appPassword: password.value });
  closePassword();
  toast(tr('Mot de passe changé'));
  void test();
}

/* ---- Alias --------------------------------------------------------------------------------------------------------------- */
const aliases = computed(
  () => outbox.value?.mailboxes.filter(({ login }) => login === box.value?.address) ?? [],
);
const alias = ref<{ address: string; displayName: string; preferred: boolean } | null>(null);

async function addAlias(): Promise<void> {
  outbox.value = await api.post<OutboxResponse>(`${url}/aliases`, alias.value!);
  alias.value = null;
  void refreshSummary();
  toast(tr('Alias ajouté. Ouvre-le et envoie-toi un e-mail de test.'));
}

/* ---- Supprimer ----------------------------------------------------------------------------------------------------------- */
async function remove(): Promise<void> {
  // Chaque client en cours n'a qu'un e-mail de prévu : le suivant
  const waiting = outbox.value!.scheduled.filter(({ mailbox }) => mailbox?.id === id).length;
  const ok = await confirmAction({
    title: tr('Supprimer {address} ?', { address: box.value!.address }),
    message: waiting
      ? tr(
          '{count} {count:client ne recevra pas la suite de ses e-mails|clients ne recevront pas la suite de leurs e-mails}. On ne lira plus non plus les réponses à cette adresse.',
          { count: waiting },
        )
      : tr('On ne pourra plus écrire de cette adresse, ni lire les réponses qui y arrivent.'),
    confirmLabel: tr('Supprimer'),
    danger: true,
  });
  if (!ok || !(await run('remove', () => api.delete<OutboxResponse>(url)))) return;
  void refreshSummary();
  toast(tr('Supprimé'));
  await router.replace('/settings/mailboxes');
}
</script>

<template>
  <SectionPage :title="title" :back="{ to: '/settings/mailboxes', label: tr('Boîtes d’envoi') }">
    <template #title>
      <h1 class="address">{{ title }}</h1>
    </template>

    <LoadState :ready="!!outbox" :error="error" @retry="load">
      <p v-if="!box" class="muted">{{ tr('Cette boîte n’existe plus.') }}</p>
      <template v-else>
        <div class="cells">
          <div class="cell">
            <div class="label">
              {{ tr('En service') }}
              <small :class="{ broken: state?.broken }">{{ state?.text }}</small>
              <small v-if="box.active && box.scheduledToday">{{
                tr('{count} encore {count:prévu|prévus} aujourd’hui', { count: box.scheduledToday })
              }}</small>
              <small v-if="box.lastPoll?.ok">{{
                tr('Réponses lues {when}', { when: momentInText(box.lastPoll.at) })
              }}</small>
            </div>
            <UiSwitch
              :model-value="box.active"
              :aria-label="tr('En service')"
              @update:model-value="setActive"
            />
          </div>
          <div class="cell">
            <div class="label">
              {{ tr('Mon adresse par défaut') }}
              <small>{{
                tr('Tous tes e-mails partent d’ici, sauf si tu en choisis une autre')
              }}</small>
            </div>
            <UiSwitch
              :model-value="box.preferred"
              :disabled="!!busy"
              :aria-label="tr('Mon adresse par défaut')"
              @update:model-value="setPreferred"
            />
          </div>
          <div class="cell test">
            <div class="label">
              {{ tr('Vérifier qu’elle marche') }}
              <small>{{
                tr('Une boîte {provider}', { provider: MAILBOX_PROVIDERS[box.provider].label })
              }}</small>
              <small v-if="box.login">{{
                tr('Alias : on se connecte avec {address}', { address: box.login })
              }}</small>
              <small v-if="!result && box.lastCheck">{{
                box.lastCheck.ok
                  ? tr('Tout marchait {when}', { when: ago(box.lastCheck.at) })
                  : tr('Raté {when}', { when: ago(box.lastCheck.at) })
              }}</small>
            </div>
            <button type="button" class="btn" :disabled="!!busy" @click="test">
              {{ busy === 'test' ? tr('Test en cours…') : tr('Tester') }}
            </button>
            <div v-if="result" class="result">
              <TestResult :result="result" />
              <p v-if="works && !box.active" class="muted">
                {{ tr('Elle est encore en pause : remets-la en service juste au-dessus.') }}
              </p>
            </div>
          </div>
          <div class="cell test">
            <div class="label">
              {{ tr('T’envoyer un e-mail de test') }}
              <small>{{ tr('Pour voir s’il arrive, sous quel nom, et essayer le suivi') }}</small>
            </div>
            <button type="button" class="btn" :disabled="!!busy" @click="sendToMe">
              {{ busy === 'test-email' ? tr('Envoi…') : tr('Envoyer') }}
            </button>
            <TestEmailOpens
              v-if="testEmail"
              :key="testEmail.messageId"
              class="result"
              :email="testEmail"
            />
          </div>
        </div>

        <h2 class="section-title">{{ tr('Réglages de la boîte') }}</h2>
        <div class="cells">
          <InputCell
            :label="tr('Nom affiché')"
            :hint="tr('L’expéditeur que voient tes clients')"
            :value="box.displayName"
            inputmode="text"
            :maxlength="120"
            wide
            :save="rename"
          />
          <InputCell
            :label="tr('E-mails par jour au plus')"
            :hint="
              box.capToday < box.dailyCap
                ? tr('{count} aujourd’hui : une boîte neuve démarre doucement', {
                    count: box.capToday,
                  })
                : undefined
            "
            :value="String(box.dailyCap)"
            :save="(text) => patch({ dailyCap: wholeNumber(text, 1, 100) })"
          />
          <div class="cell">
            <div class="label">
              {{ tr('Mot de passe') }}
              <small>{{
                tr('Changé le {date}', { date: formatDate(box.passwordUpdatedAt) })
              }}</small>
            </div>
            <button type="button" class="btn" @click="changingPassword = true">
              {{ tr('Changer') }}
            </button>
          </div>
        </div>

        <template v-if="!box.login">
          <h2 class="section-title">{{ tr('Alias') }}</h2>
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
                {{ tr('Écrire depuis une autre adresse de cette boîte') }}
                <small>{{ tr('Même mot de passe, les réponses arrivent au même endroit') }}</small>
              </div>
              <button
                type="button"
                class="btn"
                @click="alias = { address: '', displayName: box.displayName, preferred: true }"
              >
                {{ tr('Ajouter un alias') }}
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
            <span class="label danger-text">{{ tr('Supprimer cette boîte') }}</span>
          </button>
        </div>
      </template>
    </LoadState>

    <FormDialog
      v-if="alias"
      :title="tr('Ajouter un alias')"
      :hint="
        tr('Il doit déjà exister chez {provider}.', {
          provider: MAILBOX_PROVIDERS[box!.provider].label,
        })
      "
      :submit-label="tr('Ajouter')"
      :disabled="!alias.address || !alias.displayName"
      :submit="addAlias"
      @close="alias = null"
    >
      <UiField :label="tr('Adresse e-mail')">
        <input
          v-model.trim="alias.address"
          type="email"
          maxlength="254"
          autocomplete="off"
          required
        />
      </UiField>
      <UiField :label="tr('Nom affiché')" :hint="tr('L’expéditeur que voient tes clients')">
        <input v-model.trim="alias.displayName" maxlength="120" autocomplete="off" required />
      </UiField>
      <UiCheckbox v-model="alias.preferred">{{ tr('En faire mon adresse par défaut') }}</UiCheckbox>
    </FormDialog>

    <FormDialog
      v-if="changingPassword"
      :title="tr('Changer le mot de passe')"
      :submit-label="tr('Changer et tester')"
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

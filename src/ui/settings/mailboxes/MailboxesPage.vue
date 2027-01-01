<script setup lang="ts">
/** Sending mailboxes: where e-mails leave from, and whether each one works */
import { computed } from 'vue';

import type { OutboxResponse, PollReport, SendingSettings } from '../../../shared/outbox';
import { formatter } from '../../../shared/base';
import { currentLocale, tr } from '../../../shared/i18n';
import { api } from '../../api';
import { momentInText } from '../../clients/words';
import EmptyState from '../../components/EmptyState.vue';
import Icon from '../../components/Icon.vue';
import { toast } from '../../feedback';
import { plural } from '../../format';
import SectionPage from '../../layout/SectionPage.vue';
import { loadLeads } from '../../leads';
import { refreshSummary } from '../../summary';
import { useAction } from '../shared/action';
import { useLoad } from '../shared/load';
import LoadState from '../shared/LoadState.vue';
import EncryptionKeyHelp from './EncryptionKeyHelp.vue';
import SharedRules from './SharedRules.vue';
import { mailboxState } from './state';

const { data: outbox, error, load } = useLoad(() => api.get<OutboxResponse>('/outbox'));
const { busy, run } = useAction();

const boxes = computed(() =>
  (outbox.value?.mailboxes ?? []).map((box) => ({ ...box, ...mailboxState(box) })),
);
const lastRead = computed(
  () =>
    boxes.value
      .flatMap(({ lastPoll }) => (lastPoll?.ok ? lastPoll.at : []))
      .sort()
      .at(-1) ?? null,
);

function found({ replies, unsubscribes, bounces }: PollReport): string {
  const parts = [
    replies && plural(replies, 'réponse'),
    unsubscribes && tr('{count} « stop »', { count: unsubscribes }),
    bounces && plural(bounces, 'adresse invalide', 'adresses invalides'),
  ].filter((part) => !!part) as string[];
  return parts.length ? formatter(currentLocale()).list(parts) : tr('Rien de nouveau');
}

async function readNow(): Promise<void> {
  const report = await run('read', () => api.post<PollReport>('/outbox/poll'));
  if (!report) return;
  await load();
  void loadLeads();
  void refreshSummary();
  if (report.errors.length)
    toast(tr('Une boîte n’a pas répondu : la raison est écrite sous son adresse.'), 'danger');
  else toast(found(report));
}

async function save(fields: Partial<SendingSettings>): Promise<void> {
  outbox.value = await api.put<OutboxResponse>('/outbox/settings', fields);
}
</script>

<template>
  <SectionPage
    :title="tr('Boîtes d’envoi')"
    :text="tr('Tes e-mails partent de ces adresses, et on y lit les réponses.')"
  >
    <template v-if="boxes.length && outbox?.encryptionReady" #actions>
      <RouterLink class="btn primary" to="/settings/mailboxes/new">
        <Icon name="plus" :size="18" />{{ tr('Ajouter une boîte') }}
      </RouterLink>
    </template>

    <p class="notice info advice">
      <Icon name="mail" :size="17" />
      {{ tr('Inboxkit : le service repéré pour les boîtes préchauffées et la chauffe continue.') }}
    </p>

    <LoadState :ready="!!outbox" :error="error" @retry="load">
      <EncryptionKeyHelp v-if="!outbox!.encryptionReady" class="key-help" />
      <EmptyState
        v-else-if="!boxes.length"
        :title="tr('Pas encore de boîte')"
        :text="tr('Ajoute ton adresse pour envoyer tes e-mails d’ici et savoir qui les ouvre.')"
      >
        <RouterLink class="btn primary" to="/settings/mailboxes/new">{{
          tr('Ajouter une boîte')
        }}</RouterLink>
      </EmptyState>

      <div v-if="boxes.length" class="cells">
        <RouterLink
          v-for="box in boxes"
          :key="box.id"
          class="cell"
          :to="`/settings/mailboxes/${box.id}`"
        >
          <span class="label">
            <span class="address">{{ box.address }}</span>
            <small v-if="box.preferred">{{ tr('Ton adresse par défaut') }}</small>
            <small v-if="box.login">{{ tr('Alias de {address}', { address: box.login }) }}</small>
            <small :class="{ broken: box.broken }">{{ box.text }}</small>
          </span>
          <Icon name="chevronRight" :size="18" />
        </RouterLink>
        <!--
          Without the key, the server opens no mailbox: it would answer “nothing new” without having read anything
        -->
        <div v-if="outbox!.encryptionReady" class="cell">
          <div class="label">
            {{ tr('Réponses') }}
            <small>{{
              lastRead
                ? tr('Lues {when}, puis toutes les cinq minutes', { when: momentInText(lastRead) })
                : tr('Lues toutes les cinq minutes')
            }}</small>
          </div>
          <button type="button" class="btn" :disabled="!!busy" @click="readNow">
            {{ busy === 'read' ? tr('Lecture…') : tr('Lire maintenant') }}
          </button>
        </div>
      </div>

      <SharedRules v-if="boxes.length" :settings="outbox!.settings" :save="save" />
    </LoadState>
  </SectionPage>
</template>

<style scoped>
.advice,
.key-help {
  margin-bottom: var(--s5);
}

.address {
  overflow-wrap: anywhere;
}

.label .broken {
  color: var(--danger);
}
</style>

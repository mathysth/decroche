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
    replies && plural(replies, 'reply', 'replies'),
    unsubscribes && tr('{count} “stop”', { count: unsubscribes }),
    bounces && plural(bounces, 'invalid address', 'invalid addresses'),
  ].filter((part) => !!part) as string[];
  return parts.length ? formatter(currentLocale()).list(parts) : tr('Nothing new');
}

async function readNow(): Promise<void> {
  const report = await run('read', () => api.post<PollReport>('/outbox/poll'));
  if (!report) return;
  await load();
  void loadLeads();
  void refreshSummary();
  if (report.errors.length)
    toast(tr('One mailbox didn’t answer: the reason is under its address.'), 'danger');
  else toast(found(report));
}

async function save(fields: Partial<SendingSettings>): Promise<void> {
  outbox.value = await api.put<OutboxResponse>('/outbox/settings', fields);
}
</script>

<template>
  <SectionPage
    :title="tr('Sending mailboxes')"
    :text="tr('Your emails go out from these addresses, and replies are read there.')"
  >
    <template v-if="boxes.length && outbox?.encryptionReady" #actions>
      <RouterLink class="btn primary" to="/settings/mailboxes/new">
        <Icon name="plus" :size="18" />{{ tr('Add a mailbox') }}
      </RouterLink>
    </template>

    <p class="notice info advice">
      <Icon name="mail" :size="17" />
      {{ tr('Inboxkit: the shortlisted provider for pre-warmed mailboxes and ongoing warm-up.') }}
    </p>

    <LoadState :ready="!!outbox" :error="error" @retry="load">
      <EncryptionKeyHelp v-if="!outbox!.encryptionReady" class="key-help" />
      <EmptyState
        v-else-if="!boxes.length"
        :title="tr('No mailboxes yet')"
        :text="tr('Add your address to send your emails from here and see who opens them.')"
      >
        <RouterLink class="btn primary" to="/settings/mailboxes/new">{{
          tr('Add a mailbox')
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
            <small v-if="box.preferred">{{ tr('Your default address') }}</small>
            <small v-if="box.login">{{ tr('Alias of {address}', { address: box.login }) }}</small>
            <small :class="{ broken: box.broken }">{{ box.text }}</small>
          </span>
          <Icon name="chevronRight" :size="18" />
        </RouterLink>
        <!--
          Without the key, the server opens no mailbox: it would answer “nothing new” without having read anything
        -->
        <div v-if="outbox!.encryptionReady" class="cell">
          <div class="label">
            {{ tr('Replies') }}
            <small>{{
              lastRead
                ? tr('Read {when}, then every five minutes', { when: momentInText(lastRead) })
                : tr('Read every five minutes')
            }}</small>
          </div>
          <button type="button" class="btn" :disabled="!!busy" @click="readNow">
            {{ busy === 'read' ? tr('Reading…') : tr('Read now') }}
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

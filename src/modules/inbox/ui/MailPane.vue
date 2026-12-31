<script setup lang="ts">
/** Un message ouvert : qui écrit ou à qui, s'il a été lu, son texte, ses pièces jointes, et la réponse */
import { computed, onBeforeUnmount, ref, watch } from 'vue';

import {
  AddClientDialog,
  Face,
  Icon,
  LoadState,
  PaneHead,
  PickClientDialog,
} from '../../../sdk/components';
import {
  api,
  leadName,
  leads,
  momentInText,
  toast,
  tr,
  upsertLead,
  useAction,
  useLoad,
  type LeadDetail,
  type LeadSummary,
} from '../../../sdk/ui';

import type { Attachment, Conversation, Mail, NearbyMail } from '../shared/inbox';
import { API, nameOf, recipientsOf, subjectOf, viewPath } from './mail';
import MailBody from './MailBody.vue';
import MailFiles from './MailFiles.vue';
import MailRow from './MailRow.vue';
import { openedNote, openedOf } from './opened';
import ReplyBox from './ReplyBox.vue';
import ThreadMail from './ThreadMail.vue';

const props = defineProps<{
  boxId: number;
  folder: 'inbox' | 'sent';
  uid: number;
  addresses: { id: number; address: string; displayName: string; preferred: boolean }[];
  /** Le dernier message connu de ce fil : quand il change, le fil se relit */
  latest: number;
}>();
const emit = defineEmits<{
  seen: [uid: number, seen: boolean];
  answered: [];
  attached: [address: string | null, leadId: number | null];
  left: [];
}>();

const path = `${API}/${props.boxId}/messages/${props.uid}`;
const query = `?folder=${props.folder}`;
const sent = props.folder === 'sent';
const {
  data: mail,
  error,
  load,
} = useLoad(async () => {
  const found = await api.get<Mail>(path + query);
  if (!sent) emit('seen', props.uid, true);
  return found;
});

/** Le reste du fil et les autres échanges : un plus, dont l'absence n'empêche pas de lire le message */
const around = ref<Conversation | null>(null);
async function readAround(): Promise<void> {
  around.value = await api
    .get<Conversation>(`${path}/conversation${query}`)
    .catch(() => around.value);
}
void readAround();
watch(() => props.latest, readAround);
let waiting = 0;
function onSent(): void {
  emit('answered');
  // La copie se range dans « Envoyés » juste après le départ
  waiting = window.setTimeout(readAround, 2500);
}
onBeforeUnmount(() => window.clearTimeout(waiting));

const FIRST_OTHERS = 5;
const allOthers = ref(false);
const others = computed(() => {
  const found = around.value?.others ?? [];
  return allOthers.value ? found : found.slice(0, FIRST_OTHERS);
});
const hiddenOthers = computed(() => (around.value?.others.length ?? 0) - others.value.length);
const otherRow = (line: NearbyMail) => ({
  to: `${viewPath(line.folder)}/${props.boxId}/${line.uid}`,
  name: subjectOf(line.subject),
  subject: line.folder === 'sent' ? tr('Envoyé') : tr('Reçu'),
  at: line.at,
  unread: line.folder === 'inbox' && !line.seen,
  hasFiles: line.hasFiles,
  ...(line.folder === 'sent' ? openedNote(line) : {}),
});

/** L'autre personne : qui nous écrit, ou à qui on a écrit */
const other = computed(() => (sent ? mail.value?.to[0] : mail.value?.from) ?? null);
const otherName = computed(() =>
  !mail.value ? '' : sent ? recipientsOf(mail.value) : nameOf(mail.value.from),
);
/** Seulement ceux que cette personne peut ouvrir ; la liste suit dès qu'on l'ajoute */
const client = computed(() => {
  const { value } = mail;
  if (!value) return null;
  return (
    leads.value.find(
      ({ id, email }) => id === value.leadId || (!!email && email === other.value?.address),
    ) ?? null
  );
});
const opened = computed(() => (sent && mail.value ? openedOf(mail.value.opens) : null));
const recipients = computed(() =>
  [...(mail.value?.to ?? []), ...(mail.value?.cc ?? [])].map(({ address }) => address).join(', '),
);

const adding = ref(false);
const { busy, run } = useAction();
/* ---- Le rattacher à un client déjà dans la liste --------------------------------------------------------------------------- */
const attaching = ref(false);
function setClient(address: string | null, leadId: number | null): void {
  if (mail.value) mail.value = { ...mail.value, leadId };
  emit('attached', address, leadId);
}
async function attach(lead: LeadSummary): Promise<void> {
  attaching.value = false;
  const done = await run('attach', () =>
    api.post<Omit<Attachment, 'leadId'> & { lead: LeadDetail }>(`${path}/client`, {
      leadId: lead.id,
    }),
  );
  if (!done) return;
  const { eventId, addedEmail } = done;
  upsertLead(done.lead);
  setClient(addedEmail, lead.id);
  toast(
    addedEmail
      ? tr('Rattaché à {name}, avec son adresse', { name: leadName(done.lead) })
      : tr('Rattaché à {name}', { name: leadName(done.lead) }),
    'ok',
    undefined,
    {
      label: tr('Annuler'),
      run: () => void detach({ leadId: lead.id, eventId, addedEmail }),
    },
  );
}
async function detach(attachment: Attachment): Promise<void> {
  const lead = await run('attach', () => api.post<LeadDetail>(`${path}/client/undo`, attachment));
  if (!lead) return;
  upsertLead(lead);
  setClient(attachment.addedEmail, null);
}

async function markUnread(): Promise<void> {
  const done = await run('unread', () => api.patch(path, { seen: false }));
  if (!done) return;
  emit('seen', props.uid, false);
  emit('left');
}
</script>

<template>
  <PaneHead
    :back="viewPath(folder)"
    :back-label="tr('Retour aux messages')"
    :title="mail ? subjectOf(mail.subject) : ''"
  >
    <template v-if="mail && !sent" #actions>
      <button
        type="button"
        class="btn ghost icon"
        :disabled="!!busy"
        :aria-label="tr('Marquer comme non lu')"
        :title="tr('Marquer comme non lu')"
        @click="markUnread"
      >
        <Icon name="mail" :size="19" />
      </button>
    </template>
  </PaneHead>
  <div class="scroll">
    <LoadState v-if="!mail" :ready="false" :error="error" @retry="load" />
    <article v-else class="mail">
      <header>
        <Face :src="client?.photo" :name="client ? leadName(client) : otherName" :size="48" />
        <div class="who">
          <b>{{ sent ? tr('À {name}', { name: otherName }) : otherName }}</b>
          <span v-if="!sent && mail.from.name" class="muted small">{{ mail.from.address }}</span>
          <span v-if="sent" class="muted small">{{
            tr('Envoyé {when}, de {from} à {addresses}', {
              when: momentInText(mail.at),
              from: mail.from.address,
              addresses: recipients,
            })
          }}</span>
          <span v-else class="muted small">{{
            recipients
              ? tr('Reçu {when}, à {addresses}', {
                  when: momentInText(mail.at),
                  addresses: recipients,
                })
              : tr('Reçu {when}', { when: momentInText(mail.at) })
          }}</span>
        </div>
        <RouterLink v-if="client" class="btn sm" :to="`/clients/${client.id}`">{{
          tr('Voir le client')
        }}</RouterLink>
        <div v-else-if="other?.address && !mail.leadId" class="choices">
          <button
            v-if="!sent"
            type="button"
            class="btn sm"
            :disabled="!!busy"
            @click="attaching = true"
          >
            <Icon name="link" :size="16" />{{ tr('Rattacher à un client') }}
          </button>
          <button type="button" class="btn sm" :disabled="!!busy" @click="adding = true">
            <Icon name="plus" :size="16" />{{ tr('Ajouter comme client') }}
          </button>
        </div>
      </header>

      <div v-if="opened" class="opened" :class="{ sure: opened.sure }">
        <Icon :name="opened.icon" :size="20" />
        <span
          ><b>{{ opened.text }}</b
          ><span class="small">{{ opened.about }}</span>
          <ol
            v-if="mail.openLog.length > 1"
            class="list-plain small"
            :aria-label="tr('Ouvertures')"
          >
            <li v-for="at in mail.openLog" :key="at">
              {{ tr('Ouvert {when}', { when: momentInText(at) }) }}
            </li>
          </ol></span
        >
      </div>

      <MailBody
        v-if="mail.html"
        :html="mail.html"
        :title="subjectOf(mail.subject)"
        :sender="mail.from.address"
        :images="mail.showImages"
      />
      <p v-else class="muted">{{ tr('Ce message est vide.') }}</p>

      <MailFiles :files="mail.files" :path="path" :folder="folder" />

      <ReplyBox
        v-if="!sent"
        :box-id="boxId"
        :mail="mail"
        :addresses="addresses"
        :client-id="client?.id ?? null"
        @sent="onSent"
      />

      <section v-if="around?.thread.length" class="around">
        <h2>{{ tr('Dans le même fil') }}</h2>
        <ul class="list-plain">
          <ThreadMail
            v-for="line in around.thread"
            :key="`${line.folder}:${line.uid}`"
            :box-id="boxId"
            :line="line"
            @seen="emit('seen', line.uid, true)"
          />
        </ul>
      </section>
      <section v-if="others.length" class="around">
        <h2>
          {{
            tr('Autres e-mails avec {name}', { name: client ? leadName(client) : nameOf(other!) })
          }}
        </h2>
        <ul class="list-plain others">
          <MailRow
            v-for="line in others"
            :key="`${line.folder}:${line.uid}`"
            faceless
            v-bind="otherRow(line)"
          />
        </ul>
        <button v-if="hiddenOthers" type="button" class="btn ghost sm" @click="allOthers = true">
          {{ tr('Voir {count} {count:autre|autres}', { count: hiddenOthers }) }}
        </button>
      </section>
    </article>
  </div>
  <PickClientDialog
    v-if="attaching"
    :title="tr('De quel client vient cet e-mail ?')"
    @pick="attach"
    @close="attaching = false"
  />
  <AddClientDialog
    v-if="adding && other"
    :start="{ name: other.name, email: other.address }"
    @close="adding = false"
  />
</template>

<style scoped>
.mail {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 24px;
  max-width: 860px;
  padding: 24px 28px 40px;
}

header:not(.pane-head) {
  display: flex;
  align-items: flex-start;
  gap: 14px;
}

.who {
  display: grid;
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

header .btn {
  flex: none;
}

.choices {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

.opened {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 16px;
  border-radius: var(--r);
  background: var(--sunken);
}

.opened > svg {
  flex: none;
  margin-top: 2px;
}

.opened > span {
  display: grid;
}

.opened ol {
  margin-top: 6px;
}

.opened .small {
  color: var(--muted);
}

.opened.sure {
  background: var(--primary);
  color: var(--on-primary);
}

.opened.sure .small {
  color: inherit;
  opacity: 0.8;
}

.around h2 {
  margin-bottom: 4px;
  font-size: var(--fs-16);
}

.others {
  margin: 4px -10px 0;
}

.around .btn {
  margin-top: 4px;
}

@media (max-width: 860px) {
  .mail {
    padding: 18px 16px 32px;
  }

  header:not(.pane-head) {
    flex-wrap: wrap;
  }

  .who {
    flex-basis: calc(100% - 62px);
  }

  header > .btn,
  .choices {
    margin-left: 62px;
  }

  .choices {
    justify-content: flex-start;
  }
}
</style>

<script setup>
/** An open message: who writes or to whom, whether it was read, its text, its attachments, and the reply */
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { core, moment, t, useAsync } from 'decroche';

import { pathOf } from '../address.js';
import { useAction } from '../store.js';
import { nameOf, openedNote, openedOf, recipientsOf, subjectOf } from '../words.js';
import MailContent from './MailContent.vue';
import MailRow from './MailRow.vue';
import Reading from './Reading.vue';
import ReplyBox from './ReplyBox.vue';
import ThreadMail from './ThreadMail.vue';

const props = defineProps({
  boxId: { type: Number, required: true },
  folder: { type: String, required: true },
  uid: { type: Number, required: true },
  addresses: { type: Array, required: true },
  /** The list next to it, which follows what is done here */
  messages: { type: Object, required: true },
  /** The last known message of this thread: when it changes, the thread is read again */
  latest: { type: Number, required: true },
});
const emit = defineEmits(['title']);

const { boxId, folder, uid, messages } = props;
const place = { boxId, folder, uid };
const sent = folder === 'sent';
const {
  data: mail,
  error,
  reload,
} = useAsync(async () => {
  const found = await core.mail.get(place);
  if (!sent) messages.setSeen(uid, true);
  emit('title', subjectOf(found.subject));
  return found;
});

/** The rest of the thread and the other exchanges: a bonus, and the message can be read without them */
const around = ref({ thread: [], others: [] });
const readAround = async () =>
  (around.value = await core.mail.thread(place).catch(() => around.value));
watch(() => props.latest, readAround, { immediate: true });
let waiting = 0;
function onSent() {
  messages.setAnswered(uid);
  // The copy is filed in “Sent” just after it leaves
  waiting = setTimeout(readAround, 2500);
}
onBeforeUnmount(() => clearTimeout(waiting));

const FIRST_OTHERS = 5;
const allOthers = ref(false);
const others = computed(() =>
  allOthers.value ? around.value.others : around.value.others.slice(0, FIRST_OTHERS),
);
const hiddenOthers = computed(() => around.value.others.length - others.value.length);
const otherRow = (line) => ({
  to: pathOf(line.folder, boxId, line.uid),
  name: subjectOf(line.subject),
  subject: line.folder === 'sent' ? t('Sent email') : t('Received email'),
  at: line.at,
  unread: line.folder === 'inbox' && !line.seen,
  hasFiles: line.hasFiles,
  ...(line.folder === 'sent' && openedNote(line)),
});

/** The other person: who writes to us, or whom we wrote to */
const other = computed(() => (sent ? mail.value.to[0] : mail.value.from));
const otherName = computed(() => (sent ? recipientsOf(mail.value) : nameOf(mail.value.from)));
const opened = computed(() => sent && openedOf(mail.value.opens));
const about = computed(() => {
  const { at, from, to, cc } = mail.value;
  const when = moment(at);
  const addresses = [...to, ...cc].map(({ address }) => address).join(', ');
  if (sent)
    return t('Sent {when}, from {from} to {addresses}', { when, from: from.address, addresses });
  return addresses
    ? t('Received {when}, to {addresses}', { when, addresses })
    : t('Received {when}', { when });
});

/* ---- The client -------------------------------------------------------------------------------------------------- */
const { busy, run } = useAction();
/** Read again: the reply no longer goes to the same address when it is a client */
function linked(address, client) {
  messages.setClient(uid, address, client);
  return reload();
}
async function attach() {
  const client = await core.ui.pickClient({ title: t('Which client is this email from?') });
  if (!client) return;
  const link = { boxId, uid, clientId: client.id };
  const done = await run(() => core.mail.attachToClient(link));
  if (!done) return;
  await linked(done.addedEmail, { id: client.id, name: client.name });
  const text = done.addedEmail
    ? t('Linked to {name}, with their address', { name: client.name })
    : t('Linked to {name}', { name: client.name });
  if (!(await core.ui.toast({ text, undo: true }))) return;
  if (await run(() => core.mail.detachFromClient({ ...link, ...done })))
    await linked(done.addedEmail, null);
}
const add = () => core.ui.addClient({ name: other.value.name, email: other.value.address });

async function markUnread() {
  if (!(await run(() => core.mail.mark({ boxId, uid, seen: false })))) return;
  messages.setSeen(uid, false);
  core.ui.go({ to: '' });
}
defineExpose({ markUnread, ready: computed(() => !!mail.value && !busy.value) });
</script>

<template>
  <div class="scroll">
    <Reading v-if="!mail" :error="error" @retry="reload" />
    <article v-else class="message">
      <header>
        <Face :name="mail.client?.name ?? otherName" :size="48" />
        <div class="who">
          <b>{{ sent ? t('To {name}', { name: otherName }) : otherName }}</b>
          <span v-if="!sent && mail.from.name" class="muted small">{{ mail.from.address }}</span>
          <span class="muted small">{{ about }}</span>
        </div>
        <Link v-if="mail.client" class="btn sm" :to="`/clients/${mail.client.id}`">{{
          t('View client')
        }}</Link>
        <div v-else-if="other?.address && !mail.taken" class="choices">
          <button v-if="!sent" type="button" class="btn sm" :disabled="busy" @click="attach">
            <Icon name="link" :size="16" />{{ t('Link to a client') }}
          </button>
          <button type="button" class="btn sm" :disabled="busy" @click="add">
            <Icon name="plus" :size="16" />{{ t('Add as client') }}
          </button>
        </div>
      </header>

      <div v-if="opened" class="opened" :class="{ sure: opened.sure }">
        <Icon :name="opened.icon" :size="20" />
        <span
          ><b>{{ opened.text }}</b
          ><span class="small">{{ opened.about }}</span>
          <ol v-if="mail.openLog.length > 1" class="list-plain small" :aria-label="t('Opens')">
            <li v-for="at in mail.openLog" :key="at">
              {{ t('Opened {when}', { when: moment(at) }) }}
            </li>
          </ol></span
        >
      </div>

      <MailContent :box-id="boxId" :mail="mail" />
      <ReplyBox v-if="!sent" :box-id="boxId" :mail="mail" :addresses="addresses" @sent="onSent" />

      <section v-if="around.thread.length" class="around">
        <h2>{{ t('In the same thread') }}</h2>
        <ul class="list-plain">
          <ThreadMail
            v-for="line in around.thread"
            :key="`${line.folder}:${line.uid}`"
            :box-id="boxId"
            :line="line"
            @seen="messages.setSeen(line.uid, true)"
          />
        </ul>
      </section>
      <section v-if="others.length" class="around">
        <h2>
          {{ t('Other emails with {name}', { name: mail.client?.name ?? nameOf(other) }) }}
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
          {{ t('Show {count} more', { count: hiddenOthers }) }}
        </button>
      </section>
    </article>
  </div>
</template>

<style scoped>
.scroll > .notice {
  margin: 20px 28px;
}

.message {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 24px;
  max-width: 860px;
  padding: 24px 28px 40px;
}

header {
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
  .message {
    padding: 18px 16px 32px;
  }

  header {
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

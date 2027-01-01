<script setup>
/** The ones who said no before you had your answer: one email each, starting from what they had said */
import { ref } from 'vue';
import { ago, core, t } from 'decroche';

import { change, remove } from '../data.js';
import { attempt, saidIn } from '../store.js';
import Person from './Person.vue';

const props = defineProps({ candidates: Array, reasonId: Number });
const emit = defineEmits(['changed']);

/** Client the AI is writing for */
const writing = ref(null);
/** The email is read over in the client's conversation, and leaves from there */
const open = ({ clientId, subject, body }) => core.ui.writeEmail({ clientId, subject, body });
async function write({ id, clientId }) {
  writing.value = clientId;
  await attempt(async () => {
    const draft = await core.server.run({
      name: 'write',
      input: { refusalId: id, reasonId: props.reasonId },
    });
    await open(draft);
  });
  writing.value = null;
  emit('changed');
}

/** Already done another way, by phone for example: they leave the list */
const sent = (on) => ({ sentAt: on ? new Date().toISOString() : null });
async function done({ id: refusalId, clientId, client, draft }) {
  const { reasonId } = props;
  let undo;
  const ok = await attempt(async () => {
    if (draft) {
      await change('recontacts', draft.id, sent(true));
      undo = () => change('recontacts', draft.id, sent(false));
    } else {
      const { id } = await core.data.create({
        collection: 'recontacts',
        data: { clientId, refusalId, reasonId, subject: null, body: null, ...sent(true) },
      });
      undo = () => remove('recontacts', id);
    }
  });
  emit('changed');
  const text = t('{name} leaves the list', { name: client.name });
  if (!ok || !(await core.ui.toast({ text, undo: true }))) return;
  await attempt(undo);
  emit('changed');
}
const itemsOf = ({ draft }) => [
  ...(draft ? [{ key: 'write', label: t('Rewrite the email'), icon: 'refresh' }] : []),
  { key: 'done', label: t('Already done'), icon: 'check' },
];
</script>

<template>
  <section>
    <h3>{{ t('To contact again') }}</h3>
    <p class="muted small">
      {{ t('They said no before you had this reply. I write the email, you send it.') }}
    </p>
    <ul class="list-plain">
      <Person
        v-for="candidate in candidates"
        :key="candidate.clientId"
        :client="candidate.client"
        :facts="[candidate.client.city, ago(candidate.refusedAt)]"
      >
        <p>{{ saidIn(candidate) }}</p>
        <template #action>
          <button
            type="button"
            class="btn sm"
            :disabled="writing !== null"
            @click="candidate.draft ? attempt(() => open(candidate.draft)) : write(candidate)"
          >
            {{
              writing === candidate.clientId
                ? t('Writing…')
                : candidate.draft
                  ? t('Review the email')
                  : t('Write to them')
            }}
          </button>
          <Menu
            :items="itemsOf(candidate)"
            icon="more"
            :aria-label="t('More actions for {name}', { name: candidate.client.name })"
            align="end"
            button-class="btn ghost icon sm"
            :disabled="writing !== null"
            @select="$event === 'write' ? write(candidate) : done(candidate)"
          />
        </template>
      </Person>
    </ul>
  </section>
</template>

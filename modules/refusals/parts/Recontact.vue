<script setup>
/** Ceux qui ont dit non avant que tu aies ta réponse : un e-mail chacun, qui repart de ce qu'ils avaient dit */
import { ref } from 'vue';
import { ago, core, t } from 'decroche';

import { change, remove } from '../data.js';
import { attempt, saidIn } from '../store.js';
import Person from './Person.vue';

const props = defineProps({ candidates: Array, reasonId: Number });
const emit = defineEmits(['changed']);

/** Client pour qui l'IA écrit */
const writing = ref(null);
/** L'e-mail se relit dans la conversation du client, et part de là */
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

/** Déjà fait autrement, au téléphone par exemple : il quitte la liste */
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
  const text = t('{name} quitte la liste', { name: client.name });
  if (!ok || !(await core.ui.toast({ text, undo: true }))) return;
  await attempt(undo);
  emit('changed');
}
const itemsOf = ({ draft }) => [
  ...(draft ? [{ key: 'write', label: t('Réécrire l’e-mail'), icon: 'refresh' }] : []),
  { key: 'done', label: t('C’est déjà fait'), icon: 'check' },
];
</script>

<template>
  <section>
    <h3>{{ t('À recontacter') }}</h3>
    <p class="muted small">
      {{ t('Ils ont dit non avant que tu aies cette réponse. J’écris l’e-mail, tu l’envoies.') }}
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
                ? t('J’écris…')
                : candidate.draft
                  ? t('Relire l’e-mail')
                  : t('Lui écrire')
            }}
          </button>
          <Menu
            :items="itemsOf(candidate)"
            icon="more"
            :aria-label="t('Autres actions pour {name}', { name: candidate.client.name })"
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

<script setup>
/** Répondre, sous le message : dans son fil, et dans la conversation du client si c'en est un */
import { computed, nextTick, ref } from 'vue';
import { core, t } from 'decroche';

import { replySubject } from '../address.js';
import { replies, useAction } from '../store.js';
import Sender from './Sender.vue';

const props = defineProps({
  boxId: { type: Number, required: true },
  mail: { type: Object, required: true },
  addresses: { type: Array, required: true },
});
const emit = defineEmits(['sent']);

const { uid } = props.mail;
const key = `${props.boxId}:${uid}`;
const body = computed({
  get: () => replies.value[key] ?? '',
  set: (text) => {
    if (text) replies.value[key] = text;
    else delete replies.value[key];
  },
});
const open = ref(!!body.value);
const field = ref(null);
async function start() {
  open.value = true;
  await nextTick();
  field.value?.focus();
  field.value?.scrollIntoView({ block: 'nearest' });
}

const to = computed(() => props.mail.replyTo.address);
/** L'adresse qu'on préfère, sinon celle à laquelle il a écrit */
const received = [...props.mail.to, ...props.mail.cc].map(({ address }) => address);
const from = ref(
  (
    props.addresses.find(({ preferred }) => preferred) ??
    props.addresses.find(({ address }) => received.includes(address)) ??
    props.addresses[0]
  )?.id ?? null,
);
/** Choisi à chaque réponse, allumé d'abord */
const track = ref(true);

const { busy, run } = useAction();
async function send() {
  const text = body.value.trim();
  if (!text || !from.value) return;
  const done = await run(() =>
    core.mail.send({
      from: from.value,
      subject: replySubject(props.mail.subject),
      body: text,
      track: track.value,
      replyTo: { boxId: props.boxId, uid },
    }),
  );
  if (!done) return;
  body.value = '';
  track.value = true;
  open.value = false;
  core.ui.toast({ text: t('Envoyé à {address}', { address: done.to }) });
  emit('sent');
}
</script>

<template>
  <p v-if="!to" class="muted">
    {{ t('Ce message n’a pas d’adresse à qui répondre.') }}
  </p>
  <p v-else-if="!addresses.length" class="muted">
    {{
      t('Tes adresses sont en pause : remets-en une en service dans les réglages pour répondre.')
    }}
  </p>
  <button v-else-if="!open" type="button" class="btn primary start" @click="start">
    <Icon name="undo" :size="18" />{{ t('Répondre') }}
  </button>
  <form v-else class="reply" @submit.prevent="send">
    <div class="who">
      <span class="muted">{{ t('À {address}', { address: to }) }}</span>
      <Sender v-model="from" :addresses="addresses" align="end" :prefix="t('De')" />
    </div>
    <textarea
      ref="field"
      v-model="body"
      rows="7"
      maxlength="20000"
      :disabled="busy"
      :aria-label="t('Ta réponse')"
      :placeholder="t('Écris ta réponse. Ta signature s’ajoute toute seule.')"
      @keydown.meta.enter.prevent="send"
      @keydown.ctrl.enter.prevent="send"
    ></textarea>
    <div class="end">
      <Checkbox v-model="track" class="small track" :label="t('Savoir s’il l’ouvre')" />
      <button type="button" class="btn ghost" :disabled="busy" @click="open = false">
        {{ t('Fermer') }}
      </button>
      <button type="submit" class="btn primary" :disabled="!body.trim() || !from || busy">
        <Spinner v-if="busy" :size="16" />{{ t('Envoyer') }}
      </button>
    </div>
  </form>
</template>

<style scoped>
.start {
  justify-self: start;
}

.reply {
  padding: 12px 12px 10px 18px;
  border-radius: 24px;
  background: var(--sunken);
}

.reply:focus-within {
  box-shadow: inset 0 0 0 2px var(--text);
}

.who {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 12px;
  min-height: 34px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--line-on-soft);
  font-size: var(--fs-14);
  overflow-wrap: anywhere;
}

textarea {
  display: block;
  width: 100%;
  margin: 10px 0;
  padding: 0;
  border-radius: 0;
  background: none;
  line-height: 1.55;
  resize: vertical;
}

textarea:focus {
  outline: 0;
}

.track {
  margin-right: auto;
}

.end {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}
</style>

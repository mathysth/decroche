<script setup>
/**
 * A new email. To a client, it leaves from their conversation and stays there; to anyone else, directly. What was
 * started is kept in this browser, and found again in “Not sent”.
 */
import { computed, onMounted, ref, watch } from 'vue';
import { core, t } from 'decroche';

import { useAction, written } from '../store.js';
import Sender from './Sender.vue';

const props = defineProps({ addresses: { type: Array, required: true } });
const emit = defineEmits(['sent']);

const from = ref(
  (props.addresses.find(({ preferred }) => preferred) ?? props.addresses[0])?.id ?? null,
);
const track = ref(true);
const { busy, run } = useAction();

/* ---- To whom ----------------------------------------------------------------------------------------------------- */
const to = computed(() => written.value.to.trim());
/** Chosen in the list, but without an address on their page */
const missing = ref('');
async function pick() {
  const client = await core.ui.pickClient({ title: t('Who are you writing to?') });
  if (!client) return;
  missing.value = client.email ? '' : client.name;
  if (client.email) written.value.to = client.email;
}
/** Whose address was typed; null while we do not know, or while it is unfinished */
const found = ref(null);
watch(
  to,
  (address, _, onCleanup) => {
    found.value = null;
    if (!/^\S+@\S+\.\S{2,}$/.test(address)) return;
    missing.value = '';
    let late = false;
    const timer = setTimeout(async () => {
      // Offline: we ask again when sending
      const next = await core.mail.recipient({ address }).catch(() => null);
      if (!late) found.value = next;
    }, 250);
    onCleanup(() => {
      late = true;
      clearTimeout(timer);
    });
  },
  { immediate: true },
);

/* ---- Send -------------------------------------------------------------------------------------------------------- */
const ready = computed(
  () =>
    /^\S+@\S+\.\S{2,}$/.test(to.value) &&
    !!written.value.subject.trim() &&
    !!written.value.body.trim() &&
    !!from.value &&
    !found.value?.taken,
);
const EMPTY = { to: '', subject: '', body: '' };
async function send() {
  if (!ready.value) return;
  const { subject, body } = written.value;
  const done = await run(() =>
    core.mail.send({ from: from.value, to: to.value, subject, body, track: track.value }),
  );
  if (!done) return;
  written.value = { ...EMPTY };
  emit('sent');
  const text = t('Sent to {address}', { address: done.to });
  if (!done.clientId) core.ui.toast({ text });
  else if (await core.ui.toast({ text, action: t('View client') }))
    core.ui.go({ to: `/clients/${done.clientId}` });
}
async function discard() {
  const before = { ...written.value };
  written.value = { ...EMPTY };
  missing.value = '';
  if (await core.ui.toast({ text: t('Draft cleared'), undo: true })) written.value = before;
}
const started = computed(() => Object.values(written.value).some((text) => text.trim()));

const toField = ref(null);
const bodyField = ref(null);
onMounted(() => (to.value ? bodyField : toField).value?.focus());
</script>

<template>
  <div class="scroll">
    <p v-if="!addresses.length" class="muted paused">
      {{ t('Your addresses are paused: turn one back on in the settings to write.') }}
    </p>
    <form v-else class="new" @submit.prevent="send">
      <div v-if="addresses.length > 1" class="row">
        <span class="label">{{ t('From') }}</span>
        <Sender v-model="from" :addresses="addresses" />
      </div>
      <div class="row">
        <label class="label" for="new-mail-to">{{ t('To') }}</label>
        <input
          id="new-mail-to"
          ref="toField"
          v-model="written.to"
          type="text"
          inputmode="email"
          autocapitalize="off"
          autocomplete="off"
          spellcheck="false"
          maxlength="254"
          :disabled="busy"
          :placeholder="t('Their email address')"
          aria-describedby="new-mail-who"
        />
        <button type="button" class="btn sm" :disabled="busy" @click="pick">
          <Icon name="users" :size="16" />{{ t('Choose a client') }}
        </button>
      </div>
      <p id="new-mail-who" class="small who" role="status">
        <span v-if="missing" class="danger-text">{{
          t('I don’t have an email address for {name}: type it here.', { name: missing })
        }}</span>
        <span v-else-if="found?.taken" class="danger-text">{{
          t('Someone else already follows this client.')
        }}</span>
        <span v-else-if="found?.client" class="muted">{{
          t('{name}: the message will stay in their conversation.', { name: found.client.name })
        }}</span>
      </p>
      <div class="row">
        <label class="label" for="new-mail-subject">{{ t('Subject') }}</label>
        <input
          id="new-mail-subject"
          v-model="written.subject"
          type="text"
          maxlength="300"
          autocomplete="off"
          :disabled="busy"
        />
      </div>
      <textarea
        ref="bodyField"
        v-model="written.body"
        rows="14"
        maxlength="20000"
        :disabled="busy"
        :aria-label="t('Your message')"
        :placeholder="t('Write your message. Your signature is added for you.')"
        @keydown.meta.enter.prevent="send"
        @keydown.ctrl.enter.prevent="send"
      ></textarea>
      <div class="end">
        <Checkbox v-model="track" class="small track" :label="t('Know if they open it')" />
        <button v-if="started" type="button" class="btn ghost" :disabled="busy" @click="discard">
          {{ t('Clear') }}
        </button>
        <button type="submit" class="btn primary" :disabled="!ready || busy">
          <Spinner v-if="busy" :size="16" />{{ t('Send') }}
        </button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.new,
.paused {
  max-width: 860px;
  padding: 12px 28px 40px;
}

.row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 52px;
  border-bottom: 1px solid var(--line);
}

.row:focus-within {
  border-color: var(--text);
}

.label {
  flex: none;
  min-width: 44px;
  color: var(--muted);
}

.row input {
  flex: 1;
  min-width: 0;
  height: 44px;
  padding: 0;
  border-radius: 0;
  background: none;
}

.row input:focus,
textarea:focus {
  outline: 0;
}

.who:not(:empty) {
  padding: 8px 0 0 56px;
}

textarea {
  display: block;
  width: 100%;
  margin: 18px 0;
  padding: 0;
  border-radius: 0;
  background: none;
  line-height: 1.55;
  resize: vertical;
}

.end {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.track {
  margin-right: auto;
}

@media (max-width: 860px) {
  .new,
  .paused {
    padding: 4px 16px 32px;
  }
}
</style>

<script setup lang="ts">
/**
 * Répondre, sous le message. À un client, la réponse part par sa conversation : elle y reste, avec son suivi d'ouverture.
 * À quelqu'un d'autre, elle part directement, avec le message d'origine repris en dessous.
 */
import { computed, nextTick, ref } from 'vue';

import { Icon, Spinner, UiCheckbox, UiSelect } from '../../../sdk/components';
import { api, toast, tr, upsertLead, useAction, type LeadDetail } from '../../../sdk/ui';

import { personalAddress, type Mail } from '../shared/inbox';
import { API, drafts, replySubject } from './mail';

const props = defineProps<{
  boxId: number;
  mail: Mail;
  addresses: { id: number; address: string; displayName: string; preferred: boolean }[];
  /** Client de la liste ; null : quelqu'un d'autre, ou un client suivi par un autre */
  clientId: number | null;
}>();
const emit = defineEmits<{ sent: [] }>();

const key = `${props.boxId}:${props.mail.uid}`;
const body = computed({
  get: () => drafts.value[key] ?? '',
  set: (text) => {
    if (text) drafts.value[key] = text;
    else delete drafts.value[key];
  },
});
const open = ref(!!body.value);
const field = ref<HTMLTextAreaElement | null>(null);
async function start(): Promise<void> {
  open.value = true;
  await nextTick();
  field.value?.focus();
  field.value?.scrollIntoView({ block: 'nearest' });
}

/** L'adresse à laquelle il a écrit, sinon celle qu'on préfère */
function startingAddress(): number | null {
  const received = [...props.mail.to, ...props.mail.cc].map(({ address }) => address);
  const { addresses } = props;
  return (
    (
      addresses.find(({ preferred }) => preferred) ??
      addresses.find(({ address }) => received.includes(address)) ??
      addresses[0] ??
      null
    )?.id ?? null
  );
}
const from = ref(startingAddress());
const options = computed(() =>
  props.addresses.map(({ id, address, displayName }) => ({
    value: id,
    label: address,
    hint: displayName,
  })),
);
/** Par sa conversation si son adresse est connue ; un « no-reply » rattaché à lui n'est pas une adresse où lui écrire */
const personal = computed(() => (props.clientId ? personalAddress(props.mail) : null));
const to = computed(() => personal.value ?? props.mail.replyTo.address);

/** Choisi à chaque réponse, allumé d'abord */
const track = ref(true);

const { busy, run } = useAction();
async function send(): Promise<void> {
  const text = body.value.trim();
  if (!text || !from.value || busy.value) return;
  const subject = replySubject(props.mail.subject);
  const done = await run('send', async () => {
    const path = `${API}/${props.boxId}/messages/${props.mail.uid}`;
    if (personal.value) {
      upsertLead(
        await api.post<LeadDetail>(`/leads/${props.clientId}/messages/send`, {
          subject,
          body: text,
          to: [to.value],
          mailboxId: from.value,
          track: track.value,
          // Dans le fil de ce message, pas à la suite d'un autre sujet
          thread: [...props.mail.references, props.mail.messageId].filter(Boolean).slice(-50),
        }),
      );
      // Parti : ne pas savoir le marquer ne change rien pour lui
      await api.patch(path, { answered: true }).catch(() => undefined);
    } else
      await api.post(`${path}/reply`, {
        from: from.value,
        subject,
        body: text,
        track: track.value,
      });
    return true;
  });
  if (!done) return;
  body.value = '';
  track.value = true;
  open.value = false;
  toast(tr('Envoyé à {address}', { address: to.value }));
  emit('sent');
}
</script>

<template>
  <p v-if="!to" class="muted">
    {{ tr('Ce message n’a pas d’adresse à qui répondre.') }}
  </p>
  <p v-else-if="!addresses.length" class="muted">
    {{
      tr('Tes adresses sont en pause : remets-en une en service dans les réglages pour répondre.')
    }}
  </p>
  <button v-else-if="!open" type="button" class="btn primary start" @click="start">
    <Icon name="undo" :size="18" />{{ tr('Répondre') }}
  </button>
  <form v-else class="reply" @submit.prevent="send">
    <div class="who">
      <span class="muted">{{ tr('À {address}', { address: to }) }}</span>
      <UiSelect
        v-if="addresses.length > 1"
        v-model="from"
        :options="options"
        variant="bare"
        size="sm"
        align="end"
        :prefix="tr('De')"
        :aria-label="tr('Adresse d’envoi')"
      />
    </div>
    <textarea
      ref="field"
      v-model="body"
      rows="7"
      maxlength="20000"
      :disabled="!!busy"
      :aria-label="tr('Ta réponse')"
      :placeholder="tr('Écris ta réponse. Ta signature s’ajoute toute seule.')"
      @keydown.meta.enter.prevent="send"
      @keydown.ctrl.enter.prevent="send"
    ></textarea>
    <div class="end">
      <UiCheckbox v-model="track" class="small track" :label="tr('Savoir s’il l’ouvre')" />
      <button type="button" class="btn ghost" :disabled="!!busy" @click="open = false">
        {{ tr('Fermer') }}
      </button>
      <button type="submit" class="btn primary" :disabled="!body.trim() || !from || !!busy">
        <Spinner v-if="busy" :size="16" />{{ tr('Envoyer') }}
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

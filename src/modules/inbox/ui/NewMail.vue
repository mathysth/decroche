<script setup lang="ts">
/**
 * Un nouvel e-mail. À un client, il part par sa conversation et y reste ; à quelqu'un d'autre, directement. Ce qu'on a
 * commencé est gardé dans ce navigateur, et se retrouve dans « Pas envoyés ».
 */
import { computed, onMounted, ref, watch } from 'vue';

import {
  Icon,
  PaneHead,
  PickClientDialog,
  Spinner,
  UiCheckbox,
  UiSelect,
} from '../../../sdk/components';
import {
  api,
  leadName,
  leads,
  normalizeEmail,
  toast,
  tr,
  upsertLead,
  useAction,
  type LeadDetail,
  type LeadSummary,
} from '../../../sdk/ui';

import type { Recipient } from '../shared/inbox';
import { API, newMail, ROOT } from './mail';

const props = defineProps<{
  addresses: { id: number; address: string; displayName: string; preferred: boolean }[];
}>();
const emit = defineEmits<{ sent: [] }>();

const from = ref(
  (props.addresses.find(({ preferred }) => preferred) ?? props.addresses[0])?.id ?? null,
);
const options = computed(() =>
  props.addresses.map(({ id, address, displayName }) => ({
    value: id,
    label: address,
    hint: displayName,
  })),
);
const track = ref(true);

/* ---- À qui ----------------------------------------------------------------------------------------------------------------- */
const address = computed(() => normalizeEmail(newMail.value.to));
const picking = ref(false);
/** Choisi dans la liste, mais sans adresse sur sa fiche */
const missing = ref('');
function pick(lead: LeadSummary): void {
  picking.value = false;
  missing.value = lead.email ? '' : leadName(lead);
  if (lead.email) newMail.value.to = lead.email;
}
/** À qui est l'adresse tapée ; null tant qu'on ne sait pas */
const found = ref<(Recipient & { address: string }) | null>(null);
const lookUp = async (to: string): Promise<Recipient & { address: string }> => ({
  ...(await api.get<Recipient>(`${API}/recipient?address=${encodeURIComponent(to)}`)),
  address: to,
});
let timer = 0;
watch(
  address,
  (to, _before, onCleanup) => {
    window.clearTimeout(timer);
    found.value = null;
    if (!to) return;
    missing.value = '';
    let late = false;
    onCleanup(() => (late = true));
    timer = window.setTimeout(async () => {
      // Hors ligne : on le redemande au moment d'envoyer
      const next = await lookUp(to).catch(() => null);
      if (!late) found.value = next;
    }, 250);
  },
  { immediate: true },
);
const client = computed(() => leads.value.find(({ id }) => id === found.value?.leadId) ?? null);

/* ---- Envoyer --------------------------------------------------------------------------------------------------------------- */
const ready = computed(
  () =>
    !!address.value &&
    !!newMail.value.subject.trim() &&
    !!newMail.value.body.trim() &&
    !!from.value &&
    !found.value?.taken,
);
const { busy, run } = useAction();
async function send(): Promise<void> {
  const to = address.value;
  if (!ready.value || !to || busy.value) return;
  const subject = newMail.value.subject.trim();
  const body = newMail.value.body.trim();
  const done = await run('send', async () => {
    const who = found.value?.address === to ? found.value : await lookUp(to);
    if (who.leadId)
      upsertLead(
        await api.post<LeadDetail>(`/leads/${who.leadId}/messages/send`, {
          subject,
          body,
          to: [to],
          mailboxId: from.value,
          track: track.value,
        }),
      );
    else await api.post(`${API}/send`, { from: from.value, to, subject, body, track: track.value });
    return who;
  });
  if (!done) return;
  newMail.value = { to: '', subject: '', body: '' };
  toast(
    tr('Envoyé à {address}', { address: to }),
    'ok',
    undefined,
    done.leadId ? { label: tr('Voir le client'), to: `/clients/${done.leadId}` } : undefined,
  );
  emit('sent');
}
function discard(): void {
  const before = { ...newMail.value };
  newMail.value = { to: '', subject: '', body: '' };
  missing.value = '';
  toast(tr('Brouillon effacé'), 'ok', undefined, {
    label: tr('Annuler'),
    run: () => (newMail.value = before),
  });
}
const started = computed(() => Object.values(newMail.value).some((text) => text.trim()));

const toField = ref<HTMLInputElement | null>(null);
const bodyField = ref<HTMLTextAreaElement | null>(null);
onMounted(() => (newMail.value.to ? bodyField : toField).value?.focus());
</script>

<template>
  <PaneHead :back="ROOT" :back-label="tr('Retour aux messages')" :title="tr('Nouvel e-mail')" />
  <div class="scroll">
    <p v-if="!addresses.length" class="muted paused">
      {{
        tr('Tes adresses sont en pause : remets-en une en service dans les réglages pour écrire.')
      }}
    </p>
    <form v-else class="new" @submit.prevent="send">
      <div v-if="addresses.length > 1" class="row">
        <span class="label">{{ tr('De') }}</span>
        <UiSelect
          v-model="from"
          :options="options"
          variant="bare"
          size="sm"
          :aria-label="tr('Adresse d’envoi')"
        />
      </div>
      <div class="row">
        <label class="label" for="new-mail-to">{{ tr('À') }}</label>
        <input
          id="new-mail-to"
          ref="toField"
          v-model="newMail.to"
          type="text"
          inputmode="email"
          autocapitalize="off"
          autocomplete="off"
          spellcheck="false"
          maxlength="254"
          :disabled="!!busy"
          :placeholder="tr('Son adresse e-mail')"
          aria-describedby="new-mail-who"
        />
        <button type="button" class="btn sm" :disabled="!!busy" @click="picking = true">
          <Icon name="users" :size="16" />{{ tr('Choisir un client') }}
        </button>
      </div>
      <p id="new-mail-who" class="small who" role="status">
        <span v-if="missing" class="danger-text">{{
          tr('Je n’ai pas l’adresse e-mail de {name} : tape-la ici.', { name: missing })
        }}</span>
        <span v-else-if="found?.taken" class="danger-text">{{
          tr('Quelqu’un d’autre suit déjà ce client.')
        }}</span>
        <span v-else-if="client" class="muted">{{
          tr('{name} : le message restera dans sa conversation.', { name: leadName(client) })
        }}</span>
      </p>
      <div class="row">
        <label class="label" for="new-mail-subject">{{ tr('Objet') }}</label>
        <input
          id="new-mail-subject"
          v-model="newMail.subject"
          type="text"
          maxlength="300"
          autocomplete="off"
          :disabled="!!busy"
        />
      </div>
      <textarea
        ref="bodyField"
        v-model="newMail.body"
        rows="14"
        maxlength="20000"
        :disabled="!!busy"
        :aria-label="tr('Ton message')"
        :placeholder="tr('Écris ton message. Ta signature s’ajoute toute seule.')"
        @keydown.meta.enter.prevent="send"
        @keydown.ctrl.enter.prevent="send"
      ></textarea>
      <div class="end">
        <UiCheckbox v-model="track" class="small track" :label="tr('Savoir s’il l’ouvre')" />
        <button v-if="started" type="button" class="btn ghost" :disabled="!!busy" @click="discard">
          {{ tr('Effacer') }}
        </button>
        <button type="submit" class="btn primary" :disabled="!ready || !!busy">
          <Spinner v-if="busy" :size="16" />{{ tr('Envoyer') }}
        </button>
      </div>
    </form>
  </div>
  <PickClientDialog
    v-if="picking"
    :title="tr('À qui écris-tu ?')"
    @pick="pick"
    @close="picking = false"
  />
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

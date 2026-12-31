<script setup lang="ts">
/**
 * E-mail pour quelqu'un qui avait dit non, écrit par l'IA à partir de ta réponse. Tu l'envoies depuis ta messagerie,
 * puis tu dis ici qu'il est parti : c'est noté dans sa conversation.
 */
import { computed, ref } from 'vue';

import { FormDialog, RichTextEditor, UiField } from '../../../sdk/components';
import { api, copyText, errorMessage, formatMoney, toast, tr } from '../../../sdk/ui';

import type { RecontactCandidate, RecontactMessage } from '../shared/refusals';
import { writeTo, writingTo } from './overview';

const props = defineProps<{ candidate: RecontactCandidate; draft: RecontactMessage }>();
const emit = defineEmits<{ sent: []; close: [] }>();

const message = ref({ ...props.draft });
const save = () =>
  api.patch<RecontactMessage>(`/modules/refusals/recontact/${message.value.id}`, {
    subject: message.value.subject,
    body: message.value.body,
  });

async function send(): Promise<void> {
  const { id } = await save();
  await api.post(`/modules/refusals/recontact/${id}/sent`);
  emit('sent');
}

async function attempt(action: () => Promise<unknown>): Promise<void> {
  try {
    await action();
  } catch (error) {
    toast(errorMessage(error), 'danger');
  }
}

const openMail = () =>
  attempt(async () => {
    const { mailtoUrl } = await save();
    if (mailtoUrl) window.location.href = mailtoUrl;
  });

/* ---- Réécrire ------------------------------------------------------------------------------------------------------------- */
const rewriting = computed(() => writingTo.value !== null);
/** Le texte remplacé : le nouveau se lit en entier avant de choisir, un message de quelques secondes n'y suffit pas */
const previous = ref<Pick<RecontactMessage, 'subject' | 'body'> | null>(null);

const rewrite = () =>
  attempt(async () => {
    const { subject, body } = message.value;
    message.value = await writeTo(props.candidate);
    previous.value = { subject, body };
  });
/** Le serveur n'a gardé que le nouveau texte : l'ancien s'enregistre à nouveau */
function goBack(): void {
  const { subject, body } = message.value;
  Object.assign(message.value, previous.value);
  previous.value = { subject, body };
  void attempt(save);
}
</script>

<template>
  <FormDialog
    :title="
      candidate.leadName
        ? tr('E-mail pour {name}', { name: candidate.leadName })
        : tr('E-mail pour le client n° {id}', { id: candidate.leadId })
    "
    :hint="
      message.language === 'en'
        ? tr('Écrit en anglais pour {cost}. Relis-le avant de l’envoyer.', {
            cost: formatMoney(message.costUsd),
          })
        : tr('Écrit en français pour {cost}. Relis-le avant de l’envoyer.', {
            cost: formatMoney(message.costUsd),
          })
    "
    :submit-label="tr('C’est envoyé')"
    :disabled="rewriting || !message.subject.trim() || !message.body.trim()"
    :submit="send"
    wide
    @close="emit('close')"
  >
    <UiField :label="tr('Objet')">
      <input v-model="message.subject" maxlength="200" autocomplete="off" :disabled="rewriting" />
    </UiField>
    <UiField :label="tr('Message')" group>
      <RichTextEditor
        v-model="message.body"
        :label="tr('Message')"
        mode="plain"
        :rows="9"
        :maxlength="4000"
        :disabled="rewriting"
      />
    </UiField>
    <p v-if="!candidate.email" class="notice">
      {{
        tr(
          'Je n’ai pas son adresse e-mail : copie le message et passe par le formulaire de son site.',
        )
      }}
    </p>
    <div class="row">
      <button
        v-if="candidate.email"
        type="button"
        class="btn"
        :disabled="rewriting"
        @click="openMail"
      >
        {{ tr('Ouvrir dans ma messagerie') }}
      </button>
      <button
        type="button"
        class="btn"
        @click="copyText(`${message.subject}\n\n${message.body}`, tr('Objet et message copiés'))"
      >
        {{ tr('Copier') }}
      </button>
      <button type="button" class="btn ghost" :disabled="rewriting" @click="rewrite">
        {{ rewriting ? tr('J’écris…') : tr('Réécrire') }}
      </button>
      <button v-if="previous && !rewriting" type="button" class="btn ghost" @click="goBack">
        {{ tr('Revenir au texte d’avant') }}
      </button>
    </div>
  </FormDialog>
</template>

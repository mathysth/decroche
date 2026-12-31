<script setup lang="ts">
/** Le message tel qu'il le recevra : de qui, l'objet, les vrais liens, et l'image d'un module quand il part seul */
import { computed, onMounted, ref } from 'vue';

import { tr } from '../../shared/i18n';
import { languageOf, needsStopLine, STOP_FOOTER } from '../../shared/email-tracking';
import { safeUrl } from '../../shared/safe-url';
import type { LeadDetail } from '../../shared/types';
import type { MailboxSignature } from '../../shared/outbox';
import { api } from '../api';
import EmailHtml from '../components/EmailHtml.vue';
import Icon from '../components/Icon.vue';
import { useModal } from '../components/ui/modal';
import { emailImage } from '../modules/registry';

const props = defineProps<{
  lead: LeadDetail;
  to: string;
  subject: string;
  body: string;
  /** Boîte connectée d'où il part ; aucune : sa messagerie, qui n'ajoute rien */
  from: LeadDetail['sendFrom'][number] | null;
  withImage: boolean;
}>();
const emit = defineEmits<{ close: [] }>();

const root = ref<HTMLElement | null>(null);
useModal(root, { close: () => emit('close') });

/** Les adresses se cliquent, comme dans sa messagerie */
const parts = computed(() =>
  props.body
    .split(/(https?:\/\/[^\s<>()]+)/)
    .map((text, index) => ({ text, href: index % 2 ? safeUrl(text) : null })),
);

const sender = computed(() =>
  props.from ? `${props.from.displayName} <${props.from.address}>` : props.lead.senderName,
);
/** La dernière ligne, ajoutée tant qu'il n'a pas répondu */
const stopLine = computed(() =>
  props.from && needsStopLine(props.lead.events) ? STOP_FOOTER[languageOf(props.body)] : '',
);

const signature = ref('');
onMounted(async () => {
  if (!props.from) return;
  const found = await api
    .get<MailboxSignature>(`/outbox/signatures/${props.from.id}`)
    .catch(() => null);
  signature.value = found?.html ?? '';
});

/** Envoyé par Décroche, le premier e-mail peut porter l'image d'un module : une messagerie ouverte d'ici n'a que du texte */
const image = ref<{ url: string; alt: string } | null>(null);
onMounted(async () => {
  if (!props.lead.automaticSending || !props.withImage) return;
  const found = await emailImage(props.lead);
  const url = safeUrl(found?.url);
  image.value = found && url ? { ...found, url } : null;
});
</script>

<template>
  <Teleport to="body">
    <div ref="root" class="scrim" @mousedown.self="emit('close')">
      <article
        class="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="preview-title"
        tabindex="-1"
      >
        <header class="row spread">
          <h2 id="preview-title">{{ tr('Ce qu’il recevra') }}</h2>
          <button
            type="button"
            class="btn ghost icon sm"
            :aria-label="tr('Fermer')"
            :title="tr('Fermer')"
            @click="emit('close')"
          >
            <Icon name="x" :size="18" />
          </button>
        </header>
        <div class="mail">
          <p class="muted small">
            {{
              to ? tr('De {from} à {to}', { from: sender, to }) : tr('De {from}', { from: sender })
            }}
          </p>
          <h3>{{ subject.trim() || tr('Sans objet') }}</h3>
          <p class="text">
            <template v-for="(part, index) in parts" :key="index"
              ><a v-if="part.href" :href="part.href" target="_blank" rel="noopener noreferrer">{{
                part.text
              }}</a
              ><template v-else>{{ part.text }}</template></template
            >
          </p>
          <figure v-if="image">
            <img :src="image.url" :alt="image.alt" />
            <figcaption class="muted small">
              {{ tr('Ajouté quand Décroche envoie le message.') }}
            </figcaption>
          </figure>
          <div v-if="signature" class="signature">
            <EmailHtml :html="signature" :title="tr('Signature')" />
          </div>
          <p v-if="stopLine" class="muted small">{{ stopLine }}</p>
        </div>
      </article>
    </div>
  </Teleport>
</template>

<style scoped>
.dialog {
  width: min(640px, 100%);
}

.mail {
  display: grid;
  gap: 14px;
  min-height: 0;
  padding: 20px 22px 24px;
  overflow-y: auto;
  border-radius: var(--r-lg);
  background: var(--sunken);
}

.text {
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.text a {
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 3px;
}

/* Les couleurs d'une signature sont choisies pour un fond blanc */
.signature {
  padding: 12px;
  border-radius: var(--r);
  background: #fff;
}

figure {
  display: grid;
  gap: 8px;
  margin: 0;
}

figure img {
  max-width: 100%;
  height: auto;
  border-radius: var(--r);
}
</style>

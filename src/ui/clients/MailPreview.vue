<script setup lang="ts">
/**
 * The message as they will receive it: from whom, the subject, the real links, and a module's image when it goes out on
 * its own
 */
import { computed, onMounted, ref } from 'vue';

import { currentLocale, tr } from '../../shared/i18n';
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
  /** Connected mailbox it is sent from; none: their own mail app, which adds nothing */
  from: LeadDetail['sendFrom'][number] | null;
  withImage: boolean;
}>();
const emit = defineEmits<{ close: [] }>();

const root = ref<HTMLElement | null>(null);
useModal(root, { close: () => emit('close') });

/** Addresses are clickable, as in their mail app */
const parts = computed(() =>
  props.body
    .split(/(https?:\/\/[^\s<>()]+)/)
    .map((text, index) => ({ text, href: index % 2 ? safeUrl(text) : null })),
);

const sender = computed(() =>
  props.from ? `${props.from.displayName} <${props.from.address}>` : props.lead.senderName,
);
/** The last line, added as long as they haven't replied */
const stopLine = computed(() =>
  props.from && needsStopLine(props.lead.events)
    ? STOP_FOOTER[languageOf(props.body, currentLocale())]
    : '',
);

const signature = ref('');
onMounted(async () => {
  if (!props.from) return;
  const found = await api
    .get<MailboxSignature>(`/outbox/signatures/${props.from.id}`)
    .catch(() => null);
  signature.value = found?.html ?? '';
});

/** Sent by Décroche, the first e-mail can carry a module's image: a mail app opened from here only has text */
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
          <h2 id="preview-title">{{ tr('What they’ll get') }}</h2>
          <button
            type="button"
            class="btn ghost icon sm"
            :aria-label="tr('Close')"
            :title="tr('Close')"
            @click="emit('close')"
          >
            <Icon name="x" :size="18" />
          </button>
        </header>
        <div class="mail">
          <p class="muted small">
            {{
              to
                ? tr('From {from} to {to}', { from: sender, to })
                : tr('From {from}', { from: sender })
            }}
          </p>
          <h3>{{ subject.trim() || tr('No subject') }}</h3>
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
              {{ tr('Added when Décroche sends the message.') }}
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

/* A signature's colors are chosen for a white background */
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

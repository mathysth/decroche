<script setup lang="ts">
/** Les quatre e-mails d'un client tels qu'ils partiront, pour les relire avant de valider */
import { computed, ref, watch } from 'vue';

import { EMAIL_KINDS, TEXT_KIND_LABELS, type LeadDetail } from '../../../shared/types';
import { tr } from '../../../shared/i18n';
import { api } from '../../api';
import { ago } from '../../clients/words';
import { emailImage, emailTokens } from '../../modules/registry';
import { useLoad } from '../shared/load';
import LoadState from '../shared/LoadState.vue';

const props = defineProps<{
  leadId: number;
  /** Quand il est arrivé dans « À valider » */
  since: string;
}>();

const { data: lead, error, load } = useLoad(() => api.get<LeadDetail>(`/leads/${props.leadId}`));
const image = ref(false);
watch(lead, async (detail) => (image.value = !!detail && !!(await emailImage(detail))));
const emails = computed(() =>
  EMAIL_KINDS.flatMap((kind) => lead.value?.texts.find((text) => text.kind === kind) ?? []),
);

/** Une relance part dans le même fil que le premier e-mail : c'est l'objet de celui-ci qu'on lira */
function subjectOf({ kind, subject }: { kind: string; subject: string | null }): string | null {
  const [first] = emails.value;
  if (kind === 'email_after_call' || first?.kind !== 'email_after_call') return subject;
  return `Re: ${(first.subject ?? '').replace(/^\s*(re\s*:\s*)+/i, '')}`;
}

/** Les liens sont mis au moment de l'envoi ; ceux qu'on connaît déjà s'affichent */
const withLinks = (body: string): string =>
  emailTokens.value.reduce(
    (text, { token, pending, value }) =>
      text.replaceAll(token, (lead.value && value(lead.value)) ?? pending),
    body,
  );
</script>

<template>
  <LoadState :ready="!!lead" :error="error" @retry="load">
    <p v-if="lead?.emailToWrite" class="muted small">
      {{ tr('À {address}, ajouté {when}', { address: lead.emailToWrite, when: ago(since) }) }}
    </p>
    <ol class="list-plain emails">
      <li v-for="email in emails" :key="email.kind">
        <h3 class="muted small">{{ TEXT_KIND_LABELS[email.kind] }}</h3>
        <div class="me">
          <strong>{{ subjectOf(email) }}</strong>
          <p class="pre">{{ withLinks(email.body) }}</p>
        </div>
      </li>
    </ol>
    <p class="muted small added">
      {{ tr('Chacun finit par une ligne pour répondre « stop ».') }}
      <template v-if="image">{{ tr('Le premier contient une image.') }}</template>
    </p>
  </LoadState>
</template>

<style scoped>
.emails {
  display: grid;
  gap: var(--s5);
  margin-top: var(--s3);
}

.emails h3 {
  margin-bottom: var(--s1);
  font-weight: 400;
  text-align: right;
}

.me .pre {
  margin-top: var(--s2);
}

.added {
  margin-top: var(--s4);
}
</style>

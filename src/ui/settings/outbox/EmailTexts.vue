<script setup lang="ts">
/** A client's four e-mails as they will be sent, to reread them before approving */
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
  /** When it arrived in “To approve” */
  since: string;
}>();

const { data: lead, error, load } = useLoad(() => api.get<LeadDetail>(`/leads/${props.leadId}`));
const image = ref(false);
watch(lead, async (detail) => (image.value = !!detail && !!(await emailImage(detail))));
const emails = computed(() =>
  EMAIL_KINDS.flatMap((kind) => lead.value?.texts.find((text) => text.kind === kind) ?? []),
);

/** A follow-up goes in the same thread as the first e-mail: its subject is the one that will be read */
function subjectOf({ kind, subject }: { kind: string; subject: string | null }): string | null {
  const [first] = emails.value;
  if (kind === 'email_after_call' || first?.kind !== 'email_after_call') return subject;
  return `Re: ${(first.subject ?? '').replace(/^\s*(re\s*:\s*)+/i, '')}`;
}

/** Links are inserted at sending time; those already known are shown */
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

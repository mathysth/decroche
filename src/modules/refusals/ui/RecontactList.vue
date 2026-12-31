<script setup lang="ts">
/** Ceux qui ont dit non avant que tu aies ta réponse : un e-mail chacun, qui repart de ce qu'ils avaient dit */
import { ref } from 'vue';

import { ago, errorMessage, quoted, toast, tr } from '../../../sdk/ui';

import type { RecontactCandidate, RecontactMessage } from '../shared/refusals';
import { writeTo, writingTo } from './overview';
import RecontactDialog from './RecontactDialog.vue';

defineProps<{ candidates: readonly RecontactCandidate[] }>();
/** Un e-mail vient d'être retouché ou envoyé : la liste est à relire */
const emit = defineEmits<{ changed: [] }>();

const opened = ref<{ candidate: RecontactCandidate; draft: RecontactMessage } | null>(null);
async function open(candidate: RecontactCandidate): Promise<void> {
  try {
    opened.value = { candidate, draft: candidate.draft ?? (await writeTo(candidate)) };
  } catch (error) {
    toast(errorMessage(error), 'danger');
  }
}

function sent(): void {
  opened.value = null;
  toast(tr('C’est noté dans sa conversation'));
  emit('changed');
}
function close(): void {
  opened.value = null;
  emit('changed');
}
</script>

<template>
  <section>
    <h3>{{ tr('À recontacter') }}</h3>
    <p class="muted small">
      {{ tr('Ils ont dit non avant que tu aies cette réponse. J’écris l’e-mail, tu l’envoies.') }}
    </p>
    <ul class="list-plain">
      <li v-for="candidate in candidates" :key="candidate.leadId">
        <div class="grow">
          <RouterLink :to="`/clients/${candidate.leadId}`" class="name">{{
            candidate.leadName ?? tr('Client n° {id}', { id: candidate.leadId })
          }}</RouterLink>
          <span class="muted small">
            {{ [candidate.city, ago(candidate.refusedAt)].filter(Boolean).join(', ') }}
          </span>
          <p v-if="candidate.quote || candidate.summary">
            {{ candidate.quote ? quoted(candidate.quote) : candidate.summary }}
          </p>
        </div>
        <button
          type="button"
          class="btn sm"
          :disabled="writingTo !== null"
          @click="open(candidate)"
        >
          {{
            writingTo === candidate.leadId
              ? tr('J’écris…')
              : candidate.draft
                ? tr('Relire l’e-mail')
                : tr('Lui écrire')
          }}
        </button>
      </li>
    </ul>

    <RecontactDialog v-if="opened" v-bind="opened" @sent="sent" @close="close" />
  </section>
</template>

<style scoped>
li {
  display: flex;
  align-items: center;
  gap: var(--s4);
  padding: 11px 0;
  overflow-wrap: anywhere;
}

li + li {
  border-top: 1px solid var(--line-soft);
}

.name {
  margin-right: 4px;
  font-weight: 550;
}

.name:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

@media (max-width: 860px) {
  /* Le nom se touche au pouce, sans rien écarter */
  .name {
    margin-block: -11px;
    padding-block: 11px;
  }
}
</style>

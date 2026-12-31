<script setup lang="ts">
/** À valider : on relit sur place et on valide, ou on en coche plusieurs d'un coup */
import { computed, ref } from 'vue';

import type { OutgoingEmailView } from '../../../shared/outbox';
import { tr, trServer } from '../../../shared/i18n';
import UiCheckbox from '../../components/ui/UiCheckbox.vue';
import EmailTexts from './EmailTexts.vue';

const props = defineProps<{
  emails: OutgoingEmailView[];
  /** Pourquoi le serveur vient d'en refuser un, écrit sous son nom */
  refusals: Map<number, string>;
  /** Faux tant qu'aucune boîte ne peut envoyer */
  ready: boolean;
  busy: boolean;
}>();
const emit = defineEmits<{
  approve: [emails: OutgoingEmailView[]];
  remove: [email: OutgoingEmailView];
}>();

const reading = ref<number | null>(null);
const ticked = ref(new Set<number>());
/** Un e-mail validé ailleurs quitte la liste, et la sélection avec */
const chosen = computed(() => props.emails.filter(({ id }) => ticked.value.has(id)));
const every = computed(() => chosen.value.length === props.emails.length);

function tick(id: number): void {
  const next = new Set(ticked.value);
  if (!next.delete(id)) next.add(id);
  ticked.value = next;
}
function tickAll(): void {
  ticked.value = new Set(every.value ? [] : props.emails.map(({ id }) => id));
}
</script>

<template>
  <section>
    <header>
      <h2 class="section-title">
        {{ tr('À valider') }} <span class="muted num">{{ emails.length }}</span>
      </h2>
      <template v-if="emails.length > 1">
        <button
          v-if="chosen.length"
          type="button"
          class="btn primary"
          :disabled="!ready || busy"
          @click="emit('approve', chosen)"
        >
          {{
            every
              ? tr('Tout valider')
              : tr('Valider {count} {count:client|clients}', { count: chosen.length })
          }}
        </button>
        <UiCheckbox
          :model-value="every"
          :indeterminate="chosen.length > 0 && !every"
          :label="tr('Tout cocher')"
          @update:model-value="tickAll"
        />
      </template>
    </header>

    <ul class="cells">
      <li v-for="email in emails" :key="email.id" class="cell">
        <UiCheckbox
          v-if="emails.length > 1"
          :model-value="ticked.has(email.id)"
          :aria-label="tr('Cocher {name}', { name: email.leadName })"
          @update:model-value="tick(email.id)"
        />
        <div class="label">
          <RouterLink :to="`/clients/${email.leadId}`" class="client">{{
            email.leadName
          }}</RouterLink>
          <small class="ellipsis">{{ email.subject }}</small>
          <small v-if="refusals.has(email.id)" class="refusal">{{
            trServer(refusals.get(email.id))
          }}</small>
        </div>
        <button
          type="button"
          class="btn"
          :aria-expanded="reading === email.id"
          :aria-label="
            reading === email.id
              ? tr('Replier {name}', { name: email.leadName })
              : tr('Relire {name}', { name: email.leadName })
          "
          @click="reading = reading === email.id ? null : email.id"
        >
          {{ reading === email.id ? tr('Replier') : tr('Relire') }}
        </button>
        <div v-if="reading === email.id" class="reading">
          <EmailTexts :lead-id="email.leadId" :since="email.createdAt" />
          <div class="row">
            <button type="button" class="btn ghost" :disabled="busy" @click="emit('remove', email)">
              {{ tr('Retirer') }}
            </button>
            <RouterLink class="btn" :to="`/clients/${email.leadId}`">{{
              tr('Modifier')
            }}</RouterLink>
            <button
              type="button"
              class="btn"
              :class="{ primary: !chosen.length }"
              :disabled="!ready || busy"
              @click="emit('approve', [email])"
            >
              {{ tr('Valider l’envoi') }}
            </button>
          </div>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s2) var(--s4);
  min-height: var(--control-h);
  margin: var(--s8) 0 var(--s3);
}

.section-title {
  flex: 1;
  margin: 0;
}

.section-title .muted {
  font-weight: 400;
}

.cell {
  flex-wrap: wrap;
}

.client {
  width: fit-content;
}

.client:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.label .refusal {
  color: var(--danger);
}

.reading {
  flex-basis: 100%;
  padding-bottom: var(--s2);
}

.reading .row {
  justify-content: flex-end;
  margin-top: var(--s5);
}
</style>

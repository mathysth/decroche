<script setup lang="ts">
/**
 * Ce qui vient d'être décidé, au-dessus des deux gestes : de quoi annuler, et pourquoi on écarte. La raison sert à mieux
 * chercher la prochaine fois ; elle ne bloque rien, on peut passer au suivant sans répondre.
 */
import { computed, nextTick, ref, watch } from 'vue';

import { tr } from '../../../../sdk/ui';

import type { RejectReasonCode, RejectReasonInput } from '../../shared/types';
import { REJECT_REASONS } from './reject-reason';
import type { Decision } from './decisions';
import { whyRejected } from './verdict';

const props = defineProps<{ decision: Decision }>();
const emit = defineEmits<{ explain: [reason: RejectReasonInput]; undo: [] }>();

const rejected = computed(() => props.decision.kind === 'rejected');
const undoable = computed(() => rejected.value || props.decision.state === 'waiting');
const said = computed(() => {
  const { kind, items } = props.decision;
  const [first] = items;
  if (items.length === 1)
    return kind === 'accepted'
      ? tr('Tu gardes {name}.', { name: first!.name })
      : tr('Tu écartes {name}.', { name: first!.name });
  return kind === 'accepted'
    ? tr('Tu gardes {count} lieux.', { count: items.length })
    : tr('Tu écartes {count} lieux.', { count: items.length });
});
const why = computed(() => whyRejected(props.decision.reason));

/* ---- La raison, puis des mots en plus ---- */
const noting = ref(false);
const note = ref('');
const field = ref<HTMLInputElement | null>(null);
watch(
  () => props.decision,
  () => (noting.value = false),
);
async function write(): Promise<void> {
  note.value = '';
  noting.value = true;
  await nextTick();
  field.value?.focus();
}
function choose(code: RejectReasonCode): void {
  emit('explain', { code, note: null });
  // « Autre » ne dit rien tout seul
  if (code === 'other') void write();
}
/** Ce qui est tapé compte aussi quand on passe au suivant sans appuyer sur « Ajouter » */
function saveNote(): void {
  const text = note.value.trim();
  if (noting.value && text) emit('explain', { code: props.decision.reason.code, note: text });
  noting.value = false;
}
function onLeave(event: FocusEvent): void {
  // L'onglet perd la main, pas le champ
  if (document.activeElement !== event.target) saveNote();
}
function forget(): void {
  note.value = '';
  noting.value = false;
}
/** Il demande pourquoi : les touches 1 à 7 répondent */
const asking = computed(() => rejected.value && !why.value);
/** Une raison choisie d'un clic : on peut encore en dire plus */
const bare = computed(() => !!props.decision.reason.code && !props.decision.reason.note);
defineExpose({ asking, choose });
</script>

<template>
  <div class="last">
    <p role="status">
      {{ said }} <span v-if="why" class="muted">{{ why }}.</span>
      <template v-else-if="rejected">{{ tr('Pourquoi ?') }}</template>
    </p>
    <button v-if="bare && !noting" type="button" class="link" @click="write">
      {{ tr('Préciser') }}
    </button>
    <button
      v-if="undoable"
      type="button"
      class="link"
      :title="tr('Annuler ce choix (Z)')"
      @click="emit('undo')"
    >
      {{ tr('Annuler ce choix') }}
    </button>
    <RouterLink v-else-if="decision.leadId" class="link" :to="`/clients/${decision.leadId}`">{{
      tr('Voir ce client')
    }}</RouterLink>

    <form v-if="noting" @submit.prevent="saveNote" @keydown.esc.stop="forget">
      <input
        ref="field"
        v-model="note"
        type="text"
        maxlength="500"
        :aria-label="tr('Pourquoi tu l’écartes')"
        :placeholder="tr('Avec tes mots : trop loin, déjà vu, fermé l’hiver…')"
        @blur="onLeave"
      />
      <button type="submit" class="btn">{{ tr('Ajouter') }}</button>
    </form>
    <div v-else-if="asking" class="chips line">
      <button
        v-for="(reason, index) in REJECT_REASONS"
        :key="reason.code"
        type="button"
        class="chip sm"
        :title="tr('Touche {key}', { key: index + 1 })"
        @click="choose(reason.code)"
      >
        {{ reason.label }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.last {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px var(--s4);
  margin-bottom: var(--s3);
  font-size: var(--fs-14);
}

p {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.link {
  flex: none;
  padding: 4px 0;
}

.chips,
form {
  flex: 1 0 100%;
  min-width: 0;
}

form {
  display: flex;
  gap: var(--s2);
}

form input {
  flex: 1;
}

@media (hover: hover) {
  .last .chips {
    flex-wrap: wrap;
  }
}

@media (max-width: 860px) {
  .link {
    padding: 11px 0;
  }

  .chip {
    min-height: 44px;
  }
}
</style>

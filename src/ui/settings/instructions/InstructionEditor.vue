<script setup lang="ts">
/**
 * Une instruction. On écrit ce qu'on veut en plus ; le texte complet et sa réécriture attendent un clic. Rien ne
 * s'enregistre tout seul : un texte à moitié écrit partirait à l'IA.
 */
import { computed, ref } from 'vue';

import {
  AI_EXTRA_MAX,
  AI_OVERRIDE_MAX,
  assemblePrompt,
  normalizeInstruction,
  type AiInstruction,
} from '../../../shared/ai-instructions';
import { tr } from '../../../shared/i18n';
import Icon from '../../components/Icon.vue';
import Fold from '../../components/Fold.vue';
import RichTextEditor from '../../components/ui/RichTextEditor.vue';
import { copyText } from '../../feedback';
import { formatDate } from '../../format';
import { useUnsaved } from '../../unsaved';
import type { Job } from './moments';

const props = defineProps<{
  instruction: AiInstruction;
  job: Job;
  learnedRules: string[];
  learnedRulesPage: string | null;
  saving: boolean;
}>();
const emit = defineEmits<{ save: [fields: Pick<AiInstruction, 'extra' | 'override'>] }>();

/** Rempli une seule fois : une réponse du serveur n'efface pas ce qu'on tape pendant l'enregistrement */
const extra = ref('');
const start = ref('');
function reset(): void {
  extra.value = props.instruction.extra ?? '';
  start.value = props.instruction.override ?? props.instruction.base;
}
reset();

const draft = computed(() => {
  const override = normalizeInstruction(start.value);
  return {
    extra: normalizeInstruction(extra.value),
    /** Le même texte que celui de l'application n'est pas une réécriture : il continue de suivre ses mises à jour */
    override: override === props.instruction.base.trim() ? null : override,
  };
});
const dirty = computed(
  () =>
    draft.value.extra !== props.instruction.extra ||
    draft.value.override !== props.instruction.override,
);
const tooLong = computed(
  () => extra.value.length > AI_EXTRA_MAX || start.value.length > AI_OVERRIDE_MAX,
);
const full = computed(() =>
  assemblePrompt({
    base: props.instruction.base,
    language: props.instruction.language,
    ...draft.value,
  }),
);
const learned = computed(() => (props.instruction.learnedRules ? props.learnedRules : []));

useUnsaved(() => dirty.value);
</script>

<template>
  <h2 class="section-title">{{ tr('Tes instructions') }}</h2>
  <RichTextEditor
    v-model="extra"
    :label="tr('Tes instructions')"
    :rows="6"
    :maxlength="AI_EXTRA_MAX"
    :placeholder="job.example"
  />
  <p class="muted small after">
    {{
      tr(
        'Elles passent avant tout le reste. Deux choses ne bougent pas : elle n’invente rien, et elle répond sous la forme demandée.',
      )
    }}
    <template v-if="instruction.updatedAt">
      {{ tr('Changé le {date}.', { date: formatDate(instruction.updatedAt) }) }}
    </template>
  </p>

  <Fold v-if="learned.length" :title="tr('Ce qu’elle a appris')" :count="learned.length">
    <ul class="learned">
      <li v-for="rule in learned" :key="rule">{{ rule }}</li>
    </ul>
    <p v-if="learnedRulesPage">
      <RouterLink :to="learnedRulesPage">{{ tr('Corriger ce qu’elle a appris') }}</RouterLink>
    </p>
  </Fold>

  <Fold :title="tr('Tout ce qu’elle lit')">
    <div class="card">
      <p class="pre">{{ full }}</p>
    </div>
    <p v-if="learned.length" class="muted small after">
      {{ tr('Et à la suite, ce qu’elle a appris.') }}
    </p>
    <button type="button" class="btn after" @click="copyText(full, tr('Copié'))">
      <Icon name="copy" :size="17" />{{ tr('Copier') }}
    </button>
  </Fold>

  <Fold :title="tr('Réécrire le texte de départ')" :open="!!instruction.override">
    <p class="muted before">
      {{
        tr(
          'Ton texte remplace celui de l’application, qui ne le mettra plus à jour. Garde la forme de réponse demandée et l’interdiction d’inventer.',
        )
      }}
    </p>
    <RichTextEditor
      v-model="start"
      :label="tr('Texte de départ')"
      :rows="16"
      :maxlength="AI_OVERRIDE_MAX"
    />
    <button v-if="draft.override" type="button" class="btn after" @click="start = instruction.base">
      {{ tr('Remettre le texte de l’application') }}
    </button>
  </Fold>

  <div v-if="dirty" class="sticky-bar end">
    <button type="button" class="btn ghost" :disabled="saving" @click="reset">
      {{ tr('Annuler') }}
    </button>
    <button
      type="button"
      class="btn primary"
      :disabled="saving || tooLong"
      @click="emit('save', draft)"
    >
      {{ tr('Enregistrer') }}
    </button>
  </div>
</template>

<style scoped>
.section-title {
  margin-top: 0;
}

.after {
  margin-top: var(--s3);
}

.before {
  margin-bottom: var(--s3);
}

.learned {
  display: grid;
  gap: var(--s2);
  margin: 0 0 var(--s3);
  padding-left: var(--s5);
}

.card {
  max-height: 60vh;
  overflow-y: auto;
  overflow-wrap: anywhere;
}
</style>

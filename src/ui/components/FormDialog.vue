<script setup lang="ts">
/** Boîte de saisie : un titre, des champs, Annuler et un bouton principal */
import { nextTick, ref } from 'vue';

import { tr } from '../../shared/i18n';
import { errorMessage } from '../api';
import { confirmAction } from '../feedback';
import { useModal } from './ui/modal';
import { uid } from './ui/popover';

const props = defineProps<{
  title: string;
  hint?: string;
  submitLabel: string;
  disabled?: boolean;
  wide?: boolean;
  /** Ce qu'on valide ne se rattrape pas : bouton Brique */
  danger?: boolean;
  /** Enregistre ; une erreur s'affiche dans la boîte, qui reste ouverte avec la saisie */
  submit: () => Promise<void>;
}>();
const emit = defineEmits<{ close: [] }>();

const titleId = uid('form-dialog');
const saving = ref(false);
const error = ref('');
/** On a commencé à écrire : un Échap ou un clic à côté ne jette rien sans le demander */
let written = false;
function onInput({ target }: Event): void {
  written ||= !(target as Element).matches('[type="checkbox"], [type="radio"], [type="range"]');
}

async function save(): Promise<void> {
  if (saving.value || props.disabled) return;
  const focused = document.activeElement as HTMLElement | null;
  saving.value = true;
  error.value = '';
  try {
    await props.submit();
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    saving.value = false;
  }
  // Le bouton désactivé pendant l'envoi a perdu le focus : on le lui rend si la boîte est restée ouverte
  await nextTick();
  if (document.activeElement === document.body) focused?.focus();
}

function close(): void {
  if (!saving.value) emit('close');
}

async function leave(): Promise<void> {
  if (saving.value) return;
  const sure =
    !written ||
    (await confirmAction({
      title: tr('Fermer sans enregistrer ?'),
      message: tr('Ce que tu as écrit ici sera perdu.'),
      confirmLabel: tr('Fermer'),
      cancelLabel: tr('Continuer à écrire'),
    }));
  if (sure) close();
}

const root = ref<HTMLElement | null>(null);
const first = () =>
  root.value?.querySelector<HTMLElement>(
    ':is(input:not([type="file"]), textarea, select, .ui-select, [role="textbox"]):not(:disabled)',
  );
useModal(root, { close: () => void leave(), first });
</script>

<template>
  <Teleport to="body">
    <div ref="root" class="scrim" @mousedown.self.prevent="leave">
      <form
        class="dialog"
        :class="{ wide, editor: !!$slots.aside }"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        tabindex="-1"
        @submit.prevent="save"
        @input="onInput"
      >
        <div>
          <h2 :id="titleId">{{ title }}</h2>
          <p v-if="hint" class="muted">{{ hint }}</p>
        </div>
        <div class="form-layout">
          <div class="form-fields"><slot /></div>
          <div v-if="$slots.aside" class="form-aside"><slot name="aside" /></div>
        </div>
        <p v-if="error" class="danger-text small" role="alert">{{ error }}</p>
        <div class="actions">
          <button class="btn" type="button" :disabled="saving" @click="close">
            {{ tr('Annuler') }}
          </button>
          <button
            class="btn"
            :class="danger ? 'danger-solid' : 'primary'"
            type="submit"
            :disabled="saving || disabled"
          >
            {{ saving ? tr('Enregistrement…') : submitLabel }}
          </button>
        </div>
      </form>
    </div>
  </Teleport>
</template>

<style scoped>
.form-fields {
  display: flex;
  flex-direction: column;
  gap: var(--s4);
  min-width: 0;
}

.form-aside {
  min-width: 0;
  margin-top: var(--s5);
}

@media (min-width: 1000px) {
  .dialog.editor {
    width: min(1200px, 100%);
  }
  .editor .form-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(270px, 320px);
    gap: var(--s6);
  }

  .form-aside {
    position: sticky;
    top: 0;
    align-self: start;
    margin-top: 0;
  }
}
</style>

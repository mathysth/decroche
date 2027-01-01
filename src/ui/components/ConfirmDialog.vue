<script setup lang="ts">
/**
 * The question asked by `ask()` or `confirmAction()` (feedback.ts). App.vue mounts it when it opens, so it sits in
 * front of everything else.
 */
import { ref } from 'vue';

import { tr } from '../../shared/i18n';
import WhenChips from '../clients/WhenChips.vue';
import { closeDialog, dialog } from '../feedback';
import { useModal } from './ui/modal';

const root = ref<HTMLElement | null>(null);
/** The field, the first date, otherwise a button: the one that destroys nothing */
const first = () =>
  root.value?.querySelector<HTMLElement>('textarea, input, .chip') ??
  root.value?.querySelector<HTMLElement>(dialog.danger ? '.cancel' : '.confirm');
useModal(root, { close: () => closeDialog(false), first });
</script>

<template>
  <Teleport to="body">
    <div ref="root" class="scrim" @mousedown.self.prevent="closeDialog(false)">
      <div
        class="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        :aria-describedby="dialog.message ? 'dialog-message' : undefined"
        tabindex="-1"
      >
        <div>
          <h2 id="dialog-title">{{ dialog.title }}</h2>
          <p v-if="dialog.message" id="dialog-message" class="text-2">{{ dialog.message }}</p>
        </div>
        <label v-if="dialog.input" class="field">
          <span class="label">{{ dialog.input.label }}</span>
          <textarea
            v-if="dialog.input.maxLength"
            v-model="dialog.value"
            :maxlength="dialog.input.maxLength"
            rows="4"
          ></textarea>
          <input v-else v-model="dialog.value" @keydown.enter.prevent="closeDialog(true)" />
        </label>
        <label v-if="dialog.checkbox" class="choice">
          <input v-model="dialog.checked" type="checkbox" />
          <span>{{ dialog.checkbox.label }}</span>
        </label>
        <div v-if="dialog.dateTime" class="field">
          <span class="label">{{ dialog.dateTime.label }}</span>
          <WhenChips v-model="dialog.value" :label="dialog.dateTime.label" />
        </div>
        <div class="actions">
          <button type="button" class="btn cancel" @click="closeDialog(false)">
            {{ dialog.cancelLabel ?? tr('Annuler') }}
          </button>
          <button
            type="button"
            class="btn confirm"
            :class="dialog.danger ? 'danger-solid' : 'primary'"
            :disabled="!!dialog.dateTime && !dialog.value"
            @click="closeDialog(true)"
          >
            {{ dialog.confirmLabel ?? tr('Confirmer') }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
#dialog-message {
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.choice {
  display: flex;
  align-items: center;
  gap: var(--s2);
}
</style>

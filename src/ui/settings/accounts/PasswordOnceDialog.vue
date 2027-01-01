<script setup lang="ts">
/**
 * Password created by the server, to give to the person. Shown only once, so never closed by clicking outside. It is
 * already selected on opening: you copy it in one go, without a “Copy” button on a secret.
 */
import { onMounted, ref } from 'vue';

import type { AccountView } from '../../../shared/accounts';
import { tr } from '../../../shared/i18n';
import { useModal } from '../../components/ui/modal';
import { uid } from '../../components/ui/popover';

defineProps<{ person: AccountView; password: string }>();
const emit = defineEmits<{ close: [] }>();

const titleId = uid('password-once');
const root = ref<HTMLElement | null>(null);
const shown = ref<HTMLElement | null>(null);
// Esc does not close it either: only the button confirms you noted it
useModal(root, { close: () => undefined, first: () => shown.value });
onMounted(() => window.getSelection()?.selectAllChildren(shown.value!));
</script>

<template>
  <Teleport to="body">
    <div ref="root" class="scrim">
      <div
        class="dialog"
        role="alertdialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        :aria-describedby="`${titleId}-text`"
        tabindex="-1"
      >
        <div>
          <h2 :id="titleId">{{ tr('Le mot de passe de {name}', { name: person.name }) }}</h2>
          <p :id="`${titleId}-text`" class="muted">
            {{
              tr(
                'À donner avec son adresse, {email}. Note-le maintenant, il ne s’affichera plus.',
                {
                  email: person.email,
                },
              )
            }}
          </p>
        </div>
        <p ref="shown" class="password" tabindex="-1">{{ password }}</p>
        <div class="actions">
          <button type="button" class="btn primary" @click="emit('close')">
            {{ tr('Je l’ai noté') }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
/* Large enough to dictate over the phone without mistakes; a click selects it all again */
.password {
  padding: var(--s4);
  border-radius: var(--r);
  background: var(--sunken);
  font-size: var(--fs-20);
  font-weight: 600;
  letter-spacing: 0.02em;
  overflow-wrap: anywhere;
  user-select: all;
}
</style>

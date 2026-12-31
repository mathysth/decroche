<script setup lang="ts">
/**
 * Mot de passe créé par le serveur, à donner à la personne. Montré une seule fois, donc jamais fermé par un clic à côté.
 * Il est déjà sélectionné à l'ouverture : on le copie d'un geste, sans bouton « Copier » sur un secret.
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
// Échap ne le ferme pas non plus : seul le bouton dit qu'on l'a noté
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
/* Assez grand pour le dicter au téléphone sans se tromper ; un clic le reprend en entier */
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

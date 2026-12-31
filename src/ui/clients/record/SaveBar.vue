<script setup lang="ts">
/** Ce qu'on vient de changer n'est pas encore enregistré : là seulement, une barre en bas */
import { tr } from '../../../shared/i18n';
import type { Problem } from './draft';

defineProps<{
  /** Ce qui a empêché d'enregistrer : un clic y ramène */
  problem: Problem | undefined;
  /** Je suis en train de relire son site : la fiche va encore changer */
  reading: boolean;
  saving: boolean;
}>();
const emit = defineEmits<{ show: [field: string]; save: []; cancel: [] }>();
</script>

<template>
  <footer>
    <div class="bar" role="region" :aria-label="tr('Modifications')">
      <p v-if="problem" class="grow danger-text" role="alert">
        <button type="button" class="link" @click="emit('show', problem.field)">
          {{ problem.message }}
        </button>
      </p>
      <p v-else class="grow text-2">
        {{
          reading
            ? tr('Tu pourras enregistrer dès que j’aurai fini de lire son site.')
            : tr('Pas encore enregistré.')
        }}
      </p>
      <button type="button" class="btn ghost" @click="emit('cancel')">{{ tr('Annuler') }}</button>
      <button type="button" class="btn primary" :disabled="saving || reading" @click="emit('save')">
        {{ tr('Enregistrer') }}
      </button>
    </div>
  </footer>
</template>

<style scoped>
footer {
  flex: none;
  padding: 12px 32px calc(12px + env(safe-area-inset-bottom));
  border-top: 1px solid var(--line);
}

.bar {
  display: flex;
  align-items: center;
  gap: var(--s2);
  max-width: 716px;
  margin: 0 auto;
}

.link {
  text-align: left;
}

@media (max-width: 860px) {
  footer {
    padding-right: 16px;
    padding-left: 16px;
  }

  /* Un message long passe au-dessus des boutons, qui prennent toute la largeur */
  .bar {
    flex-wrap: wrap;
  }

  .grow {
    flex: 1 0 100%;
  }

  .btn {
    flex: 1;
  }
}
</style>

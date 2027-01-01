<script setup lang="ts">
/** What was just changed isn't saved yet: only then, a bar at the bottom */
import { tr } from '../../../shared/i18n';
import type { Problem } from './draft';

defineProps<{
  /** What prevented saving: a click takes you back to it */
  problem: Problem | undefined;
  /** I'm rereading their site: the record will still change */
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

  /* A long message goes above the buttons, which take the full width */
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

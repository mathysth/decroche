<script setup lang="ts">
/** Les clés : en place, ou comment les ajouter. Aucune ne se lit ni ne se tape ici. */
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';

import { tr } from '../../../shared/i18n';
import Fold from '../../components/Fold.vue';
import Icon from '../../components/Icon.vue';
import { moduleKeys } from '../../modules/registry';
import CopyLine from '../shared/CopyLine.vue';
import { WHERE_KEYS_GO } from '../shared/server-keys';

const props = defineProps<{ claude: boolean; openai: boolean }>();

const keys = computed(() => [
  {
    env: 'ANTHROPIC_API_KEY',
    name: tr('Claude, d’Anthropic'),
    use: tr('Pour chercher, lire et écrire'),
    here: props.claude,
  },
  {
    env: 'OPENAI_API_KEY',
    name: 'OpenAI',
    use: tr('Pour choisir aussi ses modèles'),
    here: props.openai,
  },
  ...moduleKeys.value,
]);
const unfolded = ref<string | null>(null);

/** « Ajouter la clé », ailleurs dans l'application, mène ici : c'est ouvert en arrivant */
const route = useRoute();
const open = ref(false);
watch(
  () => route.fullPath,
  () => (open.value ||= route.hash === '#keys'),
  { immediate: true },
);
</script>

<template>
  <Fold
    id="keys"
    v-model:open="open"
    :title="tr('Clés')"
    :hint="
      tr('{done} sur {total} en place', {
        done: keys.filter(({ here }) => here).length,
        total: keys.length,
      })
    "
  >
    <ul class="cells">
      <li v-for="{ env, name, use, here } in keys" :key="env" class="cell">
        <span class="label">
          {{ name }}
          <small>{{ use }}</small>
        </span>
        <span v-if="here" class="muted here"
          ><Icon name="check" :size="17" />{{ tr('En place') }}</span
        >
        <button
          v-else
          type="button"
          class="btn"
          :aria-label="tr('Ajouter la clé de {name}', { name })"
          :aria-expanded="unfolded === env"
          @click="unfolded = unfolded === env ? null : env"
        >
          {{ tr('Ajouter') }}
        </button>
        <div v-if="unfolded === env" class="how stack">
          <CopyLine :text="`${env}=`" />
          <p class="muted small">{{ WHERE_KEYS_GO }}</p>
        </div>
      </li>
    </ul>
    <p class="muted small after">
      {{ tr('Une clé en place ne s’affiche jamais, même à toi.') }}
    </p>
  </Fold>
</template>

<style scoped>
.cell {
  flex-wrap: wrap;
}

.here {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.how {
  flex-basis: 100%;
  padding-bottom: var(--s2);
}

.after {
  margin-top: var(--s3);
}
</style>

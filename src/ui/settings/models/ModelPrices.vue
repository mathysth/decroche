<script setup lang="ts">
/** What each model costs, for anyone who wants to compare before choosing */
import type { ModelSettingsResponse } from '../../../shared/types';
import { tr, trServer } from '../../../shared/i18n';
import Fold from '../../components/Fold.vue';
import { dollars } from './prices';

defineProps<{ models: ModelSettingsResponse }>();
</script>

<template>
  <Fold :title="tr('Le prix des modèles')">
    <p class="muted">
      {{
        tr(
          'Pour un million de jetons, des morceaux de mots : ce que l’IA lit, ce qu’elle relit, ce qu’elle écrit. Une recherche sur le web se paie en plus : {claude} les 1 000 avec Claude, {openai} avec OpenAI.',
          {
            claude: dollars(models.webSearchUsd.claude * 1000),
            openai: dollars(models.webSearchUsd.openai * 1000),
          },
        )
      }}
    </p>
    <div class="tbl-wrap">
      <table class="tbl">
        <thead>
          <tr>
            <th scope="col">{{ tr('Modèle') }}</th>
            <th scope="col" class="price">{{ tr('Lu') }}</th>
            <th scope="col" class="price">{{ tr('Relu') }}</th>
            <th scope="col" class="price">{{ tr('Écrit') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="entry in models.catalog" :key="`${entry.provider}-${entry.model}`">
            <td>{{ trServer(entry.label) }}</td>
            <td class="price num">{{ dollars(entry.inputUsd) }}</td>
            <td class="price num">{{ dollars(entry.cachedInputUsd) }}</td>
            <td class="price num">{{ dollars(entry.outputUsd) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </Fold>
</template>

<style scoped>
.muted {
  max-width: 62ch;
  margin-bottom: var(--s3);
}

.price {
  text-align: right;
}
</style>

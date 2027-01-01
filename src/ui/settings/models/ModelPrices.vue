<script setup lang="ts">
/** What each model costs, for anyone who wants to compare before choosing */
import type { ModelSettingsResponse } from '../../../shared/types';
import { tr, trServer } from '../../../shared/i18n';
import Fold from '../../components/Fold.vue';
import { dollars } from './prices';

defineProps<{ models: ModelSettingsResponse }>();
</script>

<template>
  <Fold :title="tr('What the models cost')">
    <p class="muted">
      {{
        tr(
          'For a million tokens, which are pieces of words: what the AI reads, reads again and writes. Web searches cost extra: {claude} per 1,000 with Claude, {openai} with OpenAI.',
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
            <th scope="col">{{ tr('Model') }}</th>
            <th scope="col" class="price">{{ tr('Read') }}</th>
            <th scope="col" class="price">{{ tr('Read again') }}</th>
            <th scope="col" class="price">{{ tr('Written') }}</th>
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

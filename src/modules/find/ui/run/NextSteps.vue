<script setup lang="ts">
/** Plus rien à trier : combien de gardés, les appeler, et ce qui est resté de côté */
import { computed } from 'vue';

import { formatMoney, isAdmin, plural, tr, whereNext } from '../../../../sdk/ui';

import type { DiscoverySearchDetail } from '../../shared/types';
import { isUnverified } from '../triage/table';
import { checkingCost } from '../words';

const props = defineProps<{ search: DiscoverySearchDetail; busy: boolean }>();
const emit = defineEmits<{ reverify: []; later: [] }>();

const unverified = computed(
  () =>
    props.search.items.filter((item) => item.status === 'pending' && isUnverified(item, false))
      .length,
);
const next = computed(() => whereNext(props.search.journey));
const title = computed(() => {
  const { accepted, rejected } = props.search.counts;
  if (accepted) return tr('C’est trié, {kept}.', { kept: plural(accepted, 'gardé') });
  return rejected ? tr('C’est trié, tu n’en gardes aucun.') : '';
});
</script>

<template>
  <div class="steps">
    <div v-if="title || search.counts.notQualified || unverified" class="them">
      <p v-if="title" class="title">{{ title }}</p>
      <p v-if="search.counts.notQualified">
        {{
          plural(search.counts.notQualified, 'lieu ne convient pas', 'lieux ne conviennent pas')
        }}.
        <RouterLink class="link" :to="`/find/${search.id}?view=all&filter=not_qualified`">{{
          tr('Les voir quand même')
        }}</RouterLink>
      </p>
      <p v-if="unverified">
        {{
          plural(unverified, 'lieu n’a pas pu être vérifié', 'lieux n’ont pas pu être vérifiés')
        }}.
        <button type="button" class="link" :disabled="busy" @click="emit('reverify')">
          {{
            tr('Réessayer, environ {cost}', {
              cost: formatMoney(checkingCost(search.estimate, unverified)),
            })
          }}
        </button>
      </p>
    </div>
    <div v-if="search.learningSuggestion && isAdmin" class="them">
      <p>
        {{
          tr(
            'Tu m’as dit {count} fois pourquoi tu écartais un lieu. Je peux en faire des consignes pour mieux chercher.',
            { count: search.learningSuggestion },
          )
        }}
      </p>
      <p class="links">
        <RouterLink class="link" to="/settings/learnings">{{
          tr('Voir ce que j’en tire')
        }}</RouterLink>
        <button type="button" class="link" @click="emit('later')">{{ tr('Plus tard') }}</button>
      </p>
    </div>
    <RouterLink v-if="search.counts.accepted" class="btn primary" :to="next.to">{{
      next.label
    }}</RouterLink>
  </div>
</template>

<style scoped>
.steps {
  display: grid;
  gap: var(--s4);
  justify-items: start;
}

.title {
  font-size: var(--fs-16);
  font-weight: 600;
}

.them p + p {
  margin-top: 4px;
}

.links {
  display: flex;
  gap: var(--s4);
}
</style>

<script setup lang="ts">
/** Nothing left to sort: how many kept, call them, and what was left aside */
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
  if (accepted) return tr('All sorted, {kept}.', { kept: plural(accepted, 'kept', 'kept') });
  return rejected ? tr('All sorted, you didn’t keep any.') : '';
});
</script>

<template>
  <div class="steps">
    <div v-if="title || search.counts.notQualified || unverified" class="them">
      <p v-if="title" class="title">{{ title }}</p>
      <p v-if="search.counts.notQualified">
        {{ plural(search.counts.notQualified, 'place doesn’t fit', 'places don’t fit') }}.
        <RouterLink class="link" :to="`/find/${search.id}?view=all&filter=not_qualified`">{{
          tr('See them anyway')
        }}</RouterLink>
      </p>
      <p v-if="unverified">
        {{ plural(unverified, 'place couldn’t be checked', 'places couldn’t be checked') }}.
        <button type="button" class="link" :disabled="busy" @click="emit('reverify')">
          {{
            tr('Try again, about {cost}', {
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
            'You’ve told me {count} times why you rejected a place. I can turn that into rules to search better.',
            { count: search.learningSuggestion },
          )
        }}
      </p>
      <p class="links">
        <RouterLink class="link" to="/settings/learnings">{{
          tr('See what I make of it')
        }}</RouterLink>
        <button type="button" class="link" @click="emit('later')">{{ tr('Later') }}</button>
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

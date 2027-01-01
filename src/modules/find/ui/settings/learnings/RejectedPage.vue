<script setup lang="ts">
/**
 * Rejected places: the reason first, then what the AI made of it. The name opens its record, to put it back up for
 * sorting.
 */
import { computed, ref } from 'vue';

import { LoadState, SectionPage, UiCheckbox, UiSelect } from '../../../../../sdk/components';
import { api, formatDate, tr, useFirst, useLoad } from '../../../../../sdk/ui';

import type { LearningResponse, RejectReasonCode } from '../../../shared/types';
import { REJECT_REASONS } from '../../triage/reject-reason';
import { placeLink, whatBecame, whyRejected } from './rejection';

const { data, error, load } = useLoad(() => api.get<LearningResponse>('/modules/find/learning'));

/* ---- Filters --------------------------------------------------------------------------------------------------------------- */
const reason = ref<RejectReasonCode | 'none' | 'all'>('all');
const REASONS = [
  { value: 'all' as const, label: tr('All reasons') },
  ...REJECT_REASONS.map(({ code, label }) => ({ value: code, label })),
  { value: 'none' as const, label: tr('No reason') },
];

/** 0: all searches */
const search = ref(0);
const searches = computed(() => {
  const prompts = new Map<number, string>();
  for (const { searchId, searchPrompt } of data.value?.feedback ?? [])
    if (searchId !== null) prompts.set(searchId, searchPrompt);
  return [
    { value: 0, label: tr('All searches') },
    ...[...prompts].map(([value, label]) => ({ value, label })),
  ];
});

const withRestored = ref(false);
const restored = computed(
  () => data.value?.feedback.filter(({ withdrawnAt }) => withdrawnAt).length ?? 0,
);

const found = computed(() =>
  (data.value?.feedback ?? []).filter(
    ({ code, searchId, withdrawnAt }) =>
      (withRestored.value || !withdrawnAt) &&
      (reason.value === 'all' || (code ?? 'none') === reason.value) &&
      (!search.value || searchId === search.value),
  ),
);
const { shown, more, all } = useFirst(() => found.value, 50);
</script>

<template>
  <SectionPage
    :title="tr('Rejected places')"
    :text="tr('Open a place to put it back to sort: its reason won’t count any more.')"
    :back="{ to: '/settings/learnings', label: tr('What it has learnt') }"
  >
    <LoadState :ready="!!data" :error="error" @retry="load">
      <p v-if="!data?.feedback.length" class="muted">
        {{ tr('None yet. When you reject a place in Find, say why: your reason ends up here.') }}
      </p>
      <template v-else>
        <div class="row filters">
          <UiSelect
            v-model="reason"
            :options="REASONS"
            variant="pill"
            :searchable="false"
            :aria-label="tr('Reason')"
          />
          <UiSelect
            v-model="search"
            :options="searches"
            variant="pill"
            :aria-label="tr('Web search')"
          />
          <UiCheckbox
            v-if="restored"
            v-model="withRestored"
            :label="tr('Also show the ones put back to sort ({count})', { count: restored })"
          />
        </div>

        <ul v-if="shown.length" class="cells">
          <li v-for="place in shown" :key="place.id" class="cell">
            <div class="label">
              <span>
                <RouterLink v-if="placeLink(place)" class="name" :to="placeLink(place)!">{{
                  place.candidate.name
                }}</RouterLink>
                <template v-else>{{ place.candidate.name }}</template>
                <span v-if="place.candidate.city" class="muted city">{{
                  place.candidate.city
                }}</span>
              </span>
              <span class="why">{{ whyRejected(place) }}</span>
              <small>
                {{ formatDate(place.createdAt) }}
                <RouterLink
                  v-if="place.searchId !== null"
                  class="link search"
                  :to="`/find/${place.searchId}`"
                  >{{ place.searchPrompt }}</RouterLink
                >
                <span v-else class="search">{{ tr('Search deleted') }}</span>
              </small>
              <details v-if="place.candidate.aiReason">
                <summary class="link">{{ tr('Why the AI had kept it') }}</summary>
                {{ place.candidate.aiReason }}
              </details>
            </div>
            <span class="muted state">{{ whatBecame(place) }}</span>
          </li>
        </ul>
        <p v-else class="muted">{{ tr('None with these filters.') }}</p>
        <button v-if="more" type="button" class="btn after" @click="all = true">
          {{ tr('Show all ({count})', { count: found.length }) }}
        </button>
      </template>
    </LoadState>
  </SectionPage>
</template>

<style scoped>
.filters {
  margin-bottom: var(--s4);
}

.cell {
  align-items: flex-start;
  padding-block: var(--s4);
}

.label {
  gap: 2px;
  overflow-wrap: anywhere;
}

.name:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.city {
  margin-left: var(--s2);
  font-weight: 400;
}

.why {
  font-weight: 400;
}

.search {
  margin-left: var(--s2);
}

/* The longest, and the least useful once you've said no: one more click */
details {
  color: var(--text-2);
  font-size: var(--fs-14);
  font-weight: 400;
}

summary {
  width: fit-content;
  color: var(--muted);
  list-style: none;
}

summary::-webkit-details-marker {
  display: none;
}

.state {
  flex: none;
  font-size: var(--fs-14);
}

.after {
  margin-top: var(--s4);
}
</style>

<script setup lang="ts">
/** Claude or OpenAI? What each model found and at what price, then the same requests made with both */
import { computed } from 'vue';

import { LoadState, SectionPage } from '../../../../../sdk/components';
import { api, formatMoney, plural, providerName, tr, useLoad } from '../../../../../sdk/ui';

import {
  DISCOVERY_STATUS_LABELS,
  type DiscoveryBenchmarkGroup,
  type DiscoveryBenchmarkResponse,
  type DiscoveryBenchmarkSide,
} from '../../../shared/types';
import { answer, durationText, modelText } from './comparison';

const { data, error, load } = useLoad(() =>
  api.get<DiscoveryBenchmarkResponse>('/modules/find/benchmark'),
);

/** « 12 (30 %) » */
function part(count: number, { candidates }: DiscoveryBenchmarkGroup): string {
  return candidates
    ? tr('{count} ({share}%)', { count, share: Math.round((count / candidates) * 100) })
    : String(count);
}
const price = (usd: number | null): string => (usd === null ? '—' : formatMoney(usd));
const verifiedWith = ({ verifyModels }: DiscoveryBenchmarkGroup): string =>
  tr('Checked with {models}', { models: verifyModels.map(({ model }) => model).join(', ') });

const leftOut = computed(() => {
  const { running = 0, other = 0 } = data.value ?? {};
  return [
    running && plural(running, 'search in progress', 'searches in progress'),
    other && plural(other, 'unfinished search', 'unfinished searches'),
  ]
    .filter(Boolean)
    .join(', ');
});

const sideText = ({
  qualified,
  candidates,
  costUsd,
  costPerQualifiedUsd,
}: DiscoveryBenchmarkSide) =>
  costPerQualifiedUsd === null
    ? tr('{qualified} of {candidates} {qualified:fits|fit}, for {cost}', {
        qualified,
        candidates,
        cost: formatMoney(costUsd),
      })
    : tr('{qualified} of {candidates} {qualified:fits|fit}, for {cost}, or {each} per place', {
        qualified,
        candidates,
        cost: formatMoney(costUsd),
        each: formatMoney(costPerQualifiedUsd),
      });
</script>

<template>
  <SectionPage
    wide
    :title="tr('Claude or OpenAI?')"
    :text="data ? answer(data) : undefined"
    :back="{ to: '/settings/sources', label: tr('Sources') }"
  >
    <LoadState :ready="!!data" :error="error" @retry="load">
      <template v-if="data?.groups.length">
        <div class="tbl-wrap">
          <table class="tbl stack-sm">
            <thead>
              <tr>
                <th scope="col">{{ tr('Model that searches') }}</th>
                <th scope="col" class="right">{{ tr('Searches') }}</th>
                <th scope="col" class="right">{{ tr('Places found') }}</th>
                <th scope="col" class="right">{{ tr('Fit') }}</th>
                <th scope="col" class="right">{{ tr('To check') }}</th>
                <th scope="col" class="right">{{ tr('Don’t fit') }}</th>
                <th scope="col" class="right">{{ tr('Spent') }}</th>
                <th scope="col" class="right">{{ tr('Per place that fits') }}</th>
                <th scope="col" class="right">{{ tr('Time taken') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="group in data.groups" :key="modelText(group)">
                <td class="cell-main model">
                  <strong>{{ providerName(group.provider) }}</strong>
                  {{ group.model }}
                  <span class="muted">{{ verifiedWith(group) }}</span>
                </td>
                <td class="right num" :data-label="tr('Searches')">{{ group.searches }}</td>
                <td class="right num" :data-label="tr('Places found')">
                  {{
                    group.unverified
                      ? tr('{count}, including {unread} not checked', {
                          count: group.candidates,
                          unread: group.unverified,
                        })
                      : group.candidates
                  }}
                </td>
                <td class="right num" :data-label="tr('Fit')">
                  {{ part(group.qualified, group) }}
                </td>
                <td class="right num" :data-label="tr('To check')">
                  {{ part(group.toConfirm, group) }}
                </td>
                <td class="right num" :data-label="tr('Don’t fit')">
                  {{ part(group.notQualified, group) }}
                </td>
                <td class="right num" :data-label="tr('Spent')">
                  {{ formatMoney(group.costUsd) }}
                </td>
                <td class="right num" :data-label="tr('Per place that fits')">
                  <strong>{{ price(group.costPerQualifiedUsd) }}</strong>
                </td>
                <td class="right num" :data-label="tr('Time taken')">
                  {{ group.avgDurationMs === null ? '—' : durationText(group.avgDurationMs) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="muted note">
          {{ tr('All new places count, whether you kept them or not.') }}
          {{ tr('The time taken is an average. A search picked up again later makes it longer.') }}
          <template v-if="leftOut">{{
            tr('Not counted: {searches}.', { searches: leftOut })
          }}</template>
        </p>
      </template>

      <template v-if="data">
        <h2 class="section-title">{{ tr('The same request, with both') }}</h2>
        <p v-if="!data.pairs.length" class="muted">
          {{
            tr(
              'None yet. Open a finished search and run the same one with the other: same plan, same budget, so it’s a fair comparison.',
            )
          }}
        </p>
        <p v-else class="muted before">
          {{ tr('The price leaves out the plan: the second search reuses the first one’s.') }}
        </p>
        <ul v-if="data.pairs.length" class="cells">
          <li v-for="pair in data.pairs" :key="pair.replay.searchId" class="cell column">
            <strong>{{ pair.prompt }}</strong>
            <div class="sides">
              <p v-for="side in [pair.original, pair.replay]" :key="side.searchId">
                <RouterLink :to="`/find/${side.searchId}`">{{ modelText(side) }}</RouterLink>
                <span>{{ sideText(side) }}</span>
                <span v-if="side.verifyModel !== side.model" class="muted">{{
                  tr('Checked with {models}', { models: side.verifyModel })
                }}</span>
                <span v-if="!side.finished" class="muted">{{
                  DISCOVERY_STATUS_LABELS[side.status]
                }}</span>
              </p>
            </div>
          </li>
        </ul>
      </template>
    </LoadState>
  </SectionPage>
</template>

<style scoped>
.model {
  padding-block: 10px;
  overflow-wrap: anywhere;
}

.model .muted {
  display: block;
}

.note {
  max-width: 70ch;
  margin-top: var(--s4);
}

.before {
  margin-bottom: var(--s3);
}

.sides {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr));
  gap: var(--s3) var(--s6);
}

.sides p {
  display: grid;
  justify-items: start;
  gap: 2px;
  overflow-wrap: anywhere;
}
</style>

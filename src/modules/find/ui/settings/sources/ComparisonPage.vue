<script setup lang="ts">
/** Claude ou OpenAI ? Ce que chaque modèle a trouvé et pour quel prix, puis les mêmes demandes faites avec les deux */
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
    ? tr('{count} ({share} %)', { count, share: Math.round((count / candidates) * 100) })
    : String(count);
}
const price = (usd: number | null): string => (usd === null ? '—' : formatMoney(usd));
const verifiedWith = ({ verifyModels }: DiscoveryBenchmarkGroup): string =>
  tr('Vérifié avec {models}', { models: verifyModels.map(({ model }) => model).join(', ') });

const leftOut = computed(() => {
  const { running = 0, other = 0 } = data.value ?? {};
  return [
    running && plural(running, 'recherche en cours', 'recherches en cours'),
    other && plural(other, 'recherche pas terminée', 'recherches pas terminées'),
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
    ? tr('{qualified} sur {candidates} {qualified:convient|conviennent}, pour {cost}', {
        qualified,
        candidates,
        cost: formatMoney(costUsd),
      })
    : tr(
        '{qualified} sur {candidates} {qualified:convient|conviennent}, pour {cost}, soit {each} par lieu',
        {
          qualified,
          candidates,
          cost: formatMoney(costUsd),
          each: formatMoney(costPerQualifiedUsd),
        },
      );
</script>

<template>
  <SectionPage
    wide
    :title="tr('Claude ou OpenAI ?')"
    :text="data ? answer(data) : undefined"
    :back="{ to: '/settings/sources', label: tr('Sources') }"
  >
    <LoadState :ready="!!data" :error="error" @retry="load">
      <template v-if="data?.groups.length">
        <div class="tbl-wrap">
          <table class="tbl stack-sm">
            <thead>
              <tr>
                <th scope="col">{{ tr('Modèle qui cherche') }}</th>
                <th scope="col" class="right">{{ tr('Recherches') }}</th>
                <th scope="col" class="right">{{ tr('Lieux trouvés') }}</th>
                <th scope="col" class="right">{{ tr('Conviennent') }}</th>
                <th scope="col" class="right">{{ tr('À vérifier') }}</th>
                <th scope="col" class="right">{{ tr('Ne conviennent pas') }}</th>
                <th scope="col" class="right">{{ tr('Dépensé') }}</th>
                <th scope="col" class="right">{{ tr('Par lieu qui convient') }}</th>
                <th scope="col" class="right">{{ tr('Durée') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="group in data.groups" :key="modelText(group)">
                <td class="cell-main model">
                  <strong>{{ providerName(group.provider) }}</strong>
                  {{ group.model }}
                  <span class="muted">{{ verifiedWith(group) }}</span>
                </td>
                <td class="right num" :data-label="tr('Recherches')">{{ group.searches }}</td>
                <td class="right num" :data-label="tr('Lieux trouvés')">
                  {{
                    group.unverified
                      ? tr('{count}, dont {unread} pas {unread:vérifié|vérifiés}', {
                          count: group.candidates,
                          unread: group.unverified,
                        })
                      : group.candidates
                  }}
                </td>
                <td class="right num" :data-label="tr('Conviennent')">
                  {{ part(group.qualified, group) }}
                </td>
                <td class="right num" :data-label="tr('À vérifier')">
                  {{ part(group.toConfirm, group) }}
                </td>
                <td class="right num" :data-label="tr('Ne conviennent pas')">
                  {{ part(group.notQualified, group) }}
                </td>
                <td class="right num" :data-label="tr('Dépensé')">
                  {{ formatMoney(group.costUsd) }}
                </td>
                <td class="right num" :data-label="tr('Par lieu qui convient')">
                  <strong>{{ price(group.costPerQualifiedUsd) }}</strong>
                </td>
                <td class="right num" :data-label="tr('Durée')">
                  {{ group.avgDurationMs === null ? '—' : durationText(group.avgDurationMs) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="muted note">
          {{ tr('On compte tous les lieux nouveaux, que tu les aies gardés ou non.') }}
          {{ tr('La durée est une moyenne. Une recherche reprise plus tard la rallonge.') }}
          <template v-if="leftOut">{{
            tr('Pas compté : {searches}.', { searches: leftOut })
          }}</template>
        </p>
      </template>

      <template v-if="data">
        <h2 class="section-title">{{ tr('La même demande, avec les deux') }}</h2>
        <p v-if="!data.pairs.length" class="muted">
          {{
            tr(
              'Aucune pour l’instant. Ouvre une recherche terminée et refais la même avec l’autre : même plan, même budget, la comparaison est juste.',
            )
          }}
        </p>
        <p v-else class="muted before">
          {{
            tr(
              'Le prix ne compte pas le plan : la deuxième recherche reprend celui de la première.',
            )
          }}
        </p>
        <ul v-if="data.pairs.length" class="cells">
          <li v-for="pair in data.pairs" :key="pair.replay.searchId" class="cell column">
            <strong>{{ pair.prompt }}</strong>
            <div class="sides">
              <p v-for="side in [pair.original, pair.replay]" :key="side.searchId">
                <RouterLink :to="`/find/${side.searchId}`">{{ modelText(side) }}</RouterLink>
                <span>{{ sideText(side) }}</span>
                <span v-if="side.verifyModel !== side.model" class="muted">{{
                  tr('Vérifié avec {models}', { models: side.verifyModel })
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

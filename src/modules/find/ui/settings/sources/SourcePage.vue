<script setup lang="ts">
/** Une source : ce qu'elle est, ce qu'elle a donné, et ses réglages à elle */
import { computed } from 'vue';

import {
  Icon,
  InputCell,
  LevelMeter,
  LoadState,
  SectionPage,
  UiSelect,
  UiSwitch,
} from '../../../../../sdk/components';
import { formatMoney, plural, toast, tr, useAction, wholeNumber } from '../../../../../sdk/ui';

import type { DiscoverySourceId } from '../../../shared/types';
import { SOURCE_NAMES } from '../../source-names';
import ExtraTerms from './ExtraTerms.vue';
import { closestLevel, LEVELS } from './reliability';
import SireneCodes from './SireneCodes.vue';
import SourceAbout from './SourceAbout.vue';
import { useSources, type SourcesChange } from './use-sources';
import { LAST_SOURCE, SOURCE_HINTS } from './words';

const props = defineProps<{ source: DiscoverySourceId }>();

const { data, error, load, save, switches } = useSources();
const { run } = useAction();

const config = computed(() => data.value?.settings.config);
const entry = computed(() =>
  data.value?.overview.sources.find((item) => item.source === props.source),
);
const own = computed(() => switches.value.find((item) => item.source === props.source));
const google = computed(() => data.value?.overview.google);
const ai = computed(() => data.value?.overview.ai);

async function change(what: SourcesChange): Promise<void> {
  if (await run('save', () => save(what).then(() => true))) toast(tr('C’est noté'));
}
</script>

<template>
  <SectionPage
    :title="SOURCE_NAMES[source]"
    :text="SOURCE_HINTS[source]"
    :back="{ to: '/settings/sources', label: tr('Sources') }"
  >
    <LoadState :ready="!!data" :error="error" @retry="load">
      <template v-if="data && config && entry && own">
        <div class="cells">
          <div class="cell">
            <div class="label">
              {{ tr('S’en servir') }}
              <small v-if="!own.problem">{{
                own.last ? LAST_SOURCE : tr('Pour chaque nouvelle recherche')
              }}</small>
              <small v-else :class="{ broken: own.broken }">
                {{ own.problem }}
                <RouterLink v-if="entry.missingEnv" class="link" to="/settings/models#keys">{{
                  tr('Comment l’ajouter')
                }}</RouterLink>
              </small>
            </div>
            <UiSwitch
              :model-value="own.on"
              :disabled="!!own.problem || own.last"
              :aria-label="tr('S’en servir')"
              @update:model-value="
                change(({ enabled }) => ({ enabled: { ...enabled, [source]: $event } }))
              "
            />
          </div>

          <div class="cell">
            <div class="label">
              {{ source === 'google' ? tr('Lieux complétés') : tr('Lieux trouvés') }}
              <small v-if="entry.candidates">{{
                entry.accepted
                  ? tr('Tu en as gardé {count}', { count: entry.accepted })
                  : tr('Tu n’en as gardé aucun')
              }}</small>
            </div>
            <span class="num">{{ entry.candidates }}</span>
          </div>

          <template v-if="source === 'claude' && ai">
            <div class="cell">
              <div class="label">
                {{ tr('Dépensé ce mois-ci') }}
                <small>{{
                  tr('{searches}. Budget du mois pour toute l’IA : {budget}.', {
                    searches: plural(ai.webSearches, 'recherche web', 'recherches web'),
                    budget: formatMoney(ai.budgetUsd),
                  })
                }}</small>
              </div>
              <span class="num">{{ formatMoney(ai.costUsd) }}</span>
            </div>
            <RouterLink class="cell" to="/settings/models">
              <span class="label">
                {{ tr('Ses modèles') }}
                <small>{{
                  tr('{search} cherche, {verification} vérifie', {
                    search: ai.search.model,
                    verification: ai.verification.model,
                  })
                }}</small>
              </span>
              <Icon name="chevronRight" :size="18" />
            </RouterLink>
          </template>

          <template v-if="source === 'google' && google && !entry.missingEnv">
            <div class="cell quota">
              <div class="label">{{ tr('Demandes ce mois-ci') }}</div>
              <span class="num">{{
                tr('{done} sur {total}', { done: google.used, total: config.google.monthlyCap })
              }}</span>
              <LevelMeter
                class="meter"
                mode="budget"
                :value="config.google.monthlyCap ? google.used / config.google.monthlyCap : 0"
                :label="tr('Demandes ce mois-ci')"
              />
            </div>
            <InputCell
              :label="tr('Demandes par mois au plus')"
              :hint="
                tr('Google en offre {free}. On s’arrête avant, pour ne rien payer.', {
                  free: google.freeTier,
                })
              "
              :value="String(config.google.monthlyCap)"
              :save="(text) => save(() => ({ google: { monthlyCap: wholeNumber(text, 0, 900) } }))"
            />
          </template>

          <div v-if="source === 'overture'" class="cell choice">
            <div class="label">
              {{ tr('Lieux à garder') }}
              <small>{{
                tr('Overture dit de quels lieux elle est sûre. Les autres sont souvent fermés.')
              }}</small>
            </div>
            <span class="select">
              <UiSelect
                :model-value="closestLevel(config.overture.minConfidence)"
                :options="LEVELS"
                :aria-label="tr('Lieux à garder')"
                align="end"
                @change="
                  change(({ overture }) => ({ overture: { ...overture, minConfidence: $event } }))
                "
              />
            </span>
          </div>
        </div>

        <SireneCodes v-if="source === 'sirene'" :config="config" :save="save" />
        <ExtraTerms
          v-if="
            (source === 'osm' || source === 'overture' || source === 'foursquare') &&
            !entry.missingEnv
          "
          :source="source"
          :config="config"
          :save="save"
        />
        <SourceAbout :entry="entry" :settings="data.settings" :overview="data.overview" />
      </template>
    </LoadState>
  </SectionPage>
</template>

<style scoped>
.label .broken {
  color: var(--danger);
}

.quota {
  flex-wrap: wrap;
  padding-block: var(--s4) var(--s5);
}

.quota .meter {
  width: 100%;
}

.select {
  flex: none;
  width: 210px;
}

@media (max-width: 860px) {
  .choice {
    flex-wrap: wrap;
    padding-block: var(--s4);
  }

  .choice .label {
    flex-basis: 100%;
  }

  .select {
    width: 100%;
  }
}
</style>

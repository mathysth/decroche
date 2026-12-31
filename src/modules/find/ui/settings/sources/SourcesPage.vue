<script setup lang="ts">
/** Sources : où l'IA cherche, quels lieux, et ce qui manque pour chercher mieux */
import {
  Fold,
  Icon,
  InputCell,
  LoadState,
  SectionPage,
  UiMenu,
  UiSwitch,
} from '../../../../../sdk/components';
import {
  api,
  type PlaceKindId,
  toast,
  tr,
  trServer,
  useAction,
  useLoad,
  wholeNumber,
} from '../../../../../sdk/ui';
import type { DiscoveryBenchmarkResponse, DiscoverySourceId } from '../../../shared/types';
import { SOURCE_NAMES } from '../../source-names';
import { answer } from './comparison';
import { findsNothing } from './switches';
import { asksNothing } from './terms';
import { useSources, type SourcesChange } from './use-sources';
import { LAST_SOURCE, SOURCE_HINTS } from './words';

const { data, error, load, save, switches } = useSources();
const { run } = useAction();
const { data: comparison } = useLoad(() =>
  api.get<DiscoveryBenchmarkResponse>('/modules/find/benchmark'),
);

async function change(what: SourcesChange): Promise<boolean> {
  return !!(await run('save', () => save(what).then(() => true)));
}

/* ---- Où chercher --------------------------------------------------------------------------------------------------------- */
async function use(source: DiscoverySourceId, on: boolean): Promise<void> {
  if (await change(({ enabled }) => ({ enabled: { ...enabled, [source]: on } })))
    toast(tr('C’est noté'));
}

/* ---- Quels lieux ---------------------------------------------------------------------------------------------------------- */
async function lookFor(kind: PlaceKindId, on: boolean): Promise<void> {
  if (await change(({ placeKinds }) => ({ placeKinds: { ...placeKinds, [kind]: on } })))
    toast(tr('C’est noté'));
}

/* ---- Plus de réglages ------------------------------------------------------------------------------------------------------- */
/** Le serveur mesure une zone en degrés ; on la dit en kilomètres */
const KM_PER_DEGREE = 111;

async function reset(): Promise<void> {
  const before = data.value!.settings.config;
  if (await change(() => null))
    toast(tr('C’est remis comme au départ'), 'ok', undefined, {
      label: tr('Annuler'),
      run: () => void change(() => before),
    });
}
</script>

<template>
  <SectionPage
    :title="tr('Sources')"
    :text="tr('Où l’IA cherche des lieux. Ça se change aussi pour une seule recherche.')"
  >
    <template v-if="data" #actions>
      <UiMenu
        :items="[
          {
            key: 'reset',
            label: tr('Remettre les réglages de départ'),
            disabled: !data.settings.stored,
          },
        ]"
        icon="more"
        button-class="btn ghost icon"
        align="end"
        :aria-label="tr('Autres actions')"
        @select="reset"
      />
    </template>

    <LoadState :ready="!!data" :error="error" @retry="load">
      <template v-if="data">
        <ul class="cells">
          <li
            v-for="{ source, problem, broken, on, last } in switches"
            :key="source"
            class="cell source"
          >
            <RouterLink class="open" :to="`/settings/sources/${source}`">
              <span class="label">
                {{ SOURCE_NAMES[source] }}
                <small>{{ last ? LAST_SOURCE : SOURCE_HINTS[source] }}</small>
                <small v-if="problem" :class="{ broken }">{{ problem }}</small>
              </span>
              <Icon name="chevronRight" :size="18" />
            </RouterLink>
            <UiSwitch
              :model-value="on"
              :disabled="!!problem || last"
              :aria-label="SOURCE_NAMES[source]"
              @update:model-value="use(source, $event)"
            />
          </li>
        </ul>
        <p v-if="findsNothing(switches)" class="notice after">
          <Icon name="alert" :size="16" />
          {{ tr('Aucune source ne cherche : une recherche ne trouvera rien.') }}
        </p>

        <h2 v-if="data.settings.placeKinds.length" class="section-title">
          {{ tr('Quels lieux chercher') }}
        </h2>
        <p v-if="data.settings.placeKinds.length" class="muted before">
          {{ tr('Dans les bases gratuites. Sur le web, l’IA suit ce que tu demandes.') }}
        </p>
        <ul class="cells">
          <li v-for="{ id, label, hint } in data.settings.placeKinds" :key="id" class="cell">
            <span class="label">
              {{ trServer(label) }}
              <small>{{ trServer(hint) }}</small>
            </span>
            <UiSwitch
              :model-value="data.settings.config.placeKinds[id] ?? false"
              :aria-label="trServer(label)"
              @update:model-value="lookFor(id, $event)"
            />
          </li>
        </ul>
        <p v-if="asksNothing(data.settings.config)" class="notice after">
          <Icon name="alert" :size="16" />
          {{ tr('Rien n’est choisi : les bases gratuites ne trouveront rien.') }}
        </p>

        <div class="cells compare">
          <RouterLink class="cell" to="/settings/sources/comparison">
            <span class="label">
              {{ tr('Claude ou OpenAI ?') }}
              <small v-if="comparison">{{ answer(comparison) }}</small>
            </span>
            <Icon name="chevronRight" :size="18" />
          </RouterLink>
          <RouterLink class="cell" to="/settings/models#keys">
            <span class="label">
              {{ tr('Clés') }}
              <small>{{ tr('Dans Modèles et budget') }}</small>
            </span>
            <Icon name="chevronRight" :size="18" />
          </RouterLink>
        </div>

        <Fold :title="tr('Plus de réglages')">
          <div class="cells">
            <InputCell
              :label="tr('Garder les réponses')"
              :hint="
                tr('Pour ne pas redemander la même zone aux bases gratuites. 0 : on redemande.')
              "
              :unit="tr('jours')"
              :value="String(data.settings.config.cacheDays)"
              :save="(text) => save(() => ({ cacheDays: wholeNumber(text, 0, 365) }))"
            />
            <InputCell
              :label="tr('Plus grande zone')"
              :hint="tr('D’un bord à l’autre. Plus large, seuls le web et Sirene sont interrogés.')"
              unit="km"
              :value="String(Math.round(data.settings.config.maxAreaDegrees * KM_PER_DEGREE))"
              :save="
                (text) =>
                  save(() => ({ maxAreaDegrees: wholeNumber(text, 6, 2220) / KM_PER_DEGREE }))
              "
            />
          </div>
        </Fold>
      </template>
    </LoadState>
  </SectionPage>
</template>

<style scoped>
/* Deux gestes sur une ligne : le nom ouvre la source, l'interrupteur la coupe */
.source {
  gap: 0;
  padding: 0 var(--s5) 0 0;
}

.open {
  display: flex;
  flex: 1;
  align-items: center;
  align-self: stretch;
  gap: var(--s3);
  min-width: 0;
  padding: 10px 14px 10px var(--s5);
}

.open:hover {
  background: var(--raised);
}

/* Le bloc coupe ce qui dépasse */
.open:focus-visible {
  outline-offset: -2px;
}

.open svg {
  flex: none;
}

.open .label {
  display: grid;
  flex: 1;
  min-width: 0;
  font-weight: 500;
  line-height: 1.35;
}

.open small {
  color: var(--muted);
  font-size: var(--fs-14);
  font-weight: 400;
}

.open small.broken {
  color: var(--danger);
}

.source > :last-child {
  padding-left: 14px;
}

.before {
  margin-bottom: var(--s3);
}

.after {
  margin-top: var(--s3);
}

.compare {
  margin-top: var(--s8);
}

@media (max-width: 860px) {
  .source {
    padding-right: var(--s4);
  }

  .open {
    padding-left: var(--s4);
  }
}
</style>

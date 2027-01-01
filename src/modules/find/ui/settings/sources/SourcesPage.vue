<script setup lang="ts">
/** Sources: where we search, which clients, and what is missing to search better */
import { computed, ref } from 'vue';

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
  confirmAction,
  loadEnabledModules,
  type PlaceKindId,
  toast,
  tr,
  trServer,
  useAction,
  useLoad,
  wholeNumber,
} from '../../../../../sdk/ui';
import type { BusinessType, BusinessTypeInput } from '../../../shared/business-types';
import type {
  DiscoveryBenchmarkResponse,
  DiscoverySourceId,
  SourcesSettingsResponse,
} from '../../../shared/types';
import { sourceName } from '../../source-names';
import BusinessTypeDialog from './BusinessTypeDialog.vue';
import { answer } from './comparison';
import { findsNothing } from './switches';
import { asksNothing } from './terms';
import { useSources, type SourcesChange } from './use-sources';
import { LAST_SOURCE, sourceHint } from './words';

const { data, error, load, save, switches } = useSources();
const { run } = useAction();
const { data: comparison } = useLoad(() =>
  api.get<DiscoveryBenchmarkResponse>('/modules/find/benchmark'),
);

async function change(what: SourcesChange): Promise<boolean> {
  return !!(await run('save', () => save(what).then(() => true)));
}

/* ---- Where to search ----------------------------------------------------------------------------------------------------- */
async function use(source: DiscoverySourceId, on: boolean): Promise<void> {
  if (await change(({ enabled }) => ({ enabled: { ...enabled, [source]: on } })))
    toast(tr('C’est noté'));
}

/* ---- Which clients -------------------------------------------------------------------------------------------------------- */
const kinds = computed(() =>
  data.value!.settings.placeKinds.map((kind) => ({
    kind,
    own: data.value!.settings.ownTypes.find(({ id }) => id === kind.id) ?? null,
  })),
);
async function lookFor(kind: PlaceKindId, on: boolean): Promise<void> {
  if (await change(({ placeKinds }) => ({ placeKinds: { ...placeKinds, [kind]: on } })))
    toast(tr('C’est noté'));
}

/** Type being written; `new` for a new one */
const editing = ref<BusinessType | 'new' | null>(null);
const TYPES = '/modules/find/sources/types';
/** It can be picked everywhere a client's kind is stated */
async function takeTypes(settings: SourcesSettingsResponse): Promise<void> {
  data.value = { ...data.value!, settings };
  editing.value = null;
  await loadEnabledModules().catch(() => undefined);
}
async function saveType(input: BusinessTypeInput): Promise<void> {
  const type = editing.value;
  await takeTypes(
    type && type !== 'new'
      ? await api.put<SourcesSettingsResponse>(`${TYPES}/${type.id}`, input)
      : await api.post<SourcesSettingsResponse>(TYPES, input),
  );
  toast(tr('C’est noté'));
}
async function removeType({ id, label }: BusinessType): Promise<void> {
  const sure = await confirmAction({
    title: tr('Supprimer {name} ?', { name: label }),
    message: tr('On ne le cherchera plus. Les clients de ce type restent.'),
    confirmLabel: tr('Supprimer'),
    danger: true,
  });
  if (!sure) return;
  const next = await run('type', () => api.delete<SourcesSettingsResponse>(`${TYPES}/${id}`));
  if (next) await takeTypes(next);
}

/* ---- More settings ---------------------------------------------------------------------------------------------------------- */
/** The server measures an area in degrees; we state it in kilometers */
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
    :text="tr('Où chercher de nouveaux clients. Ça se change aussi pour une seule recherche.')"
  >
    <template v-if="data" #actions>
      <RouterLink class="btn" to="/settings/sources/add">
        <Icon name="plus" :size="17" />{{ tr('Ajouter une source') }}
      </RouterLink>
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
            v-for="{ source, type, problem, broken, on, last } in switches"
            :key="source"
            class="cell source"
          >
            <RouterLink class="open" :to="`/settings/sources/${source}`">
              <span class="label">
                {{ sourceName(source) }}
                <small>{{ last ? LAST_SOURCE : sourceHint({ id: source, type }) }}</small>
                <small v-if="problem" :class="{ broken }">{{ problem }}</small>
              </span>
              <Icon name="chevronRight" :size="18" />
            </RouterLink>
            <UiSwitch
              :model-value="on"
              :disabled="!!problem || last"
              :aria-label="sourceName(source)"
              @update:model-value="use(source, $event)"
            />
          </li>
        </ul>
        <p v-if="findsNothing(switches)" class="notice after">
          <Icon name="alert" :size="16" />
          {{ tr('Aucune source ne cherche : une recherche ne trouvera rien.') }}
        </p>

        <h2 class="section-title">{{ tr('Quels clients chercher') }}</h2>
        <p class="muted before">
          {{
            tr(
              'Décris un métier pour que les bases gratuites le trouvent mieux. Sans rien ici, elles prennent les mots de ta demande.',
            )
          }}
        </p>
        <ul class="cells">
          <li v-for="{ kind, own } in kinds" :key="kind.id" class="cell" :class="{ source: own }">
            <button v-if="own" type="button" class="open" @click="editing = own">
              <span class="label">
                {{ kind.label }}
                <small>{{ kind.hint }}</small>
              </span>
              <Icon name="edit" :size="17" />
            </button>
            <span v-else class="label">
              {{ trServer(kind.label) }}
              <small>{{ trServer(kind.hint) }}</small>
            </span>
            <UiSwitch
              :model-value="data.settings.config.placeKinds[kind.id] ?? false"
              :aria-label="own ? kind.label : trServer(kind.label)"
              @update:model-value="lookFor(kind.id, $event)"
            />
          </li>
          <li class="cell">
            <button type="button" class="btn" @click="editing = 'new'">
              <Icon name="plus" :size="17" />{{ tr('Ajouter un type de clients') }}
            </button>
          </li>
        </ul>
        <p v-if="asksNothing(data.settings)" class="notice after">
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

    <BusinessTypeDialog
      v-if="editing"
      :type="editing === 'new' ? null : editing"
      :submit="saveType"
      @close="editing = null"
      @remove="editing && editing !== 'new' && removeType(editing)"
    />
  </SectionPage>
</template>

<style scoped>
/* Two actions on one row: the name opens the source, the switch turns it off */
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
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.open:hover {
  background: var(--raised);
}

/* The block cuts off whatever overflows */
.open:focus-visible {
  outline-offset: -2px;
}

.open svg {
  flex: none;
  color: var(--muted);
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

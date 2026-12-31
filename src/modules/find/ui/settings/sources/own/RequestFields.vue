<script setup lang="ts">
/** Ce qu'on demande au service : son adresse, ce qui y change à chaque recherche, et la clé */
import { computed, ref } from 'vue';

import { UiField, UiSegmented, UiSelect } from '../../../../../../sdk/components';
import { tr } from '../../../../../../sdk/ui';
import {
  type KeyPlace,
  MAX_PAGE_SIZE,
  MAX_PAGES,
  type OwnSourceConfig,
  type Variable,
  VARIABLES,
} from '../../../../shared/own-sources';
import { usedVariables, VARIABLE_NAMES } from './own-source';

const config = defineModel<OwnSourceConfig>('config', { required: true });
const key = defineModel<string>('apiKey', { required: true });
defineProps<{
  /** Les derniers caractères de la clé gardée ; null s'il n'y en a pas */
  keptKey: string | null;
}>();

const change = (fields: Partial<OwnSourceConfig>) =>
  (config.value = { ...config.value, ...fields });
const used = computed(() => usedVariables(config.value));

/* ---- Un mot touché s'écrit là où était le curseur ---------------------------------------------------------------------- */
const url = ref<HTMLInputElement | null>(null);
const body = ref<HTMLTextAreaElement | null>(null);
const last = ref<'url' | 'body'>('url');
function insert(name: Variable): void {
  const where = last.value === 'body' && config.value.method === 'POST' ? 'body' : 'url';
  const field = where === 'body' ? body.value : url.value;
  if (!field) return;
  field.focus();
  field.setRangeText(`{${name}}`, field.selectionStart ?? 0, field.selectionEnd ?? 0, 'end');
  change({ [where]: field.value });
}

const METHODS = [
  { value: 'GET', label: tr('Lire (GET)') },
  { value: 'POST', label: tr('Envoyer (POST)') },
] as const;
const PLACES: { value: KeyPlace; label: string }[] = [
  { value: 'none', label: tr('Pas de clé') },
  { value: 'bearer', label: tr('En-tête Authorization (Bearer)') },
  { value: 'header', label: tr('Un autre en-tête') },
  { value: 'query', label: tr('Dans l’adresse') },
];
const FIRST = [
  { value: '1', label: '1' },
  { value: '0', label: '0' },
] as const;
const numberOf = (event: Event, max: number) =>
  Math.min(max, Math.max(1, Math.round(Number((event.target as HTMLInputElement).value)) || 1));
</script>

<template>
  <UiField
    :label="tr('Adresse à appeler')"
    :hint="tr('Celle que donne sa documentation, avec les mots ci-dessous là où ça change.')"
  >
    <input
      ref="url"
      type="url"
      maxlength="2000"
      required
      autocomplete="off"
      spellcheck="false"
      placeholder="https://api.example.com/search?q={query}&near={city}"
      :value="config.url"
      @input="change({ url: ($event.target as HTMLInputElement).value })"
      @focus="last = 'url'"
    />
  </UiField>
  <UiField :label="tr('Façon de demander')" group>
    <UiSegmented
      :model-value="config.method"
      :options="[...METHODS]"
      :label="tr('Façon de demander')"
      class="method"
      @update:model-value="change({ method: $event })"
    />
  </UiField>
  <UiField
    v-if="config.method === 'POST'"
    :label="tr('Ce qu’on envoie, en JSON')"
    :hint="tr('Les mots aussi se mettent entre guillemets.')"
  >
    <textarea
      ref="body"
      rows="5"
      maxlength="10000"
      spellcheck="false"
      placeholder='{ "search": "{query}" }'
      :value="config.body"
      @input="change({ body: ($event.target as HTMLTextAreaElement).value })"
      @focus="last = 'body'"
    ></textarea>
  </UiField>
  <UiField
    :label="tr('Ce qui change à chaque recherche')"
    :hint="tr('Touche un mot pour l’écrire là où est ton curseur.')"
    group
  >
    <div class="chips">
      <button
        v-for="name in VARIABLES"
        :key="name"
        type="button"
        class="chip sm"
        :class="{ on: used.has(name) }"
        @mousedown.prevent
        @click="insert(name)"
      >
        {{ VARIABLE_NAMES[name] }}
      </button>
    </div>
  </UiField>

  <div v-if="used.has('limit') || used.has('page') || used.has('offset')" class="fields">
    <UiField v-if="used.has('limit') || used.has('offset')" :label="tr('Fiches par page')">
      <input
        type="number"
        min="1"
        :max="MAX_PAGE_SIZE"
        :value="config.pageSize"
        @change="change({ pageSize: numberOf($event, MAX_PAGE_SIZE) })"
      />
    </UiField>
    <UiField v-if="used.has('page') || used.has('offset')" :label="tr('Pages lues au plus')">
      <input
        type="number"
        min="1"
        :max="MAX_PAGES"
        :value="config.maxPages"
        @change="change({ maxPages: numberOf($event, MAX_PAGES) })"
      />
    </UiField>
    <UiField v-if="used.has('page')" :label="tr('Numéro de la première page')" group>
      <UiSegmented
        :model-value="String(config.firstPage) as '0' | '1'"
        :options="[...FIRST]"
        :label="tr('Numéro de la première page')"
        @update:model-value="change({ firstPage: $event === '0' ? 0 : 1 })"
      />
    </UiField>
  </div>

  <div class="fields">
    <UiField :label="tr('Où va la clé')" group>
      <UiSelect
        :model-value="config.auth.place"
        :options="PLACES"
        :searchable="false"
        :aria-label="tr('Où va la clé')"
        @change="change({ auth: { ...config.auth, place: $event } })"
      />
    </UiField>
    <UiField v-if="config.auth.place === 'header'" :label="tr('Nom de l’en-tête')">
      <input
        maxlength="60"
        required
        autocomplete="off"
        placeholder="X-Api-Key"
        :value="config.auth.name"
        @input="
          change({ auth: { ...config.auth, name: ($event.target as HTMLInputElement).value } })
        "
      />
    </UiField>
    <UiField v-if="config.auth.place === 'query'" :label="tr('Nom du paramètre')">
      <input
        maxlength="60"
        required
        autocomplete="off"
        placeholder="api_key"
        :value="config.auth.name"
        @input="
          change({ auth: { ...config.auth, name: ($event.target as HTMLInputElement).value } })
        "
      />
    </UiField>
    <UiField
      v-if="config.auth.place !== 'none'"
      :label="tr('Clé')"
      :hint="
        keptKey === null
          ? tr('Gardée chiffrée. Personne ne la reverra ici.')
          : tr('Laisse vide pour garder celle d’avant.')
      "
    >
      <input
        v-model="key"
        type="password"
        maxlength="2000"
        autocomplete="new-password"
        :required="keptKey === null"
        :placeholder="keptKey ? `…${keptKey}` : undefined"
      />
    </UiField>
  </div>
</template>

<style scoped>
.method {
  align-self: flex-start;
}

.fields {
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
}
</style>

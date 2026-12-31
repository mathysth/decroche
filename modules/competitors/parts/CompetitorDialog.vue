<script setup>
/** Un concurrent : son nom, son site, pour qui il est. Avec un site, l'IA commence tout de suite à le lire. */
import { computed, reactive } from 'vue';
import { core, t, useAsync } from 'decroche';

import { saveCompetitor } from '../store.js';

const props = defineProps({ competitor: Object });
const emit = defineEmits(['saved', 'close']);

const form = reactive({
  name: props.competitor?.name ?? '',
  website: props.competitor?.website ?? '',
  kind: props.competitor?.kind ?? null,
});
const { data: known } = useAsync(() => core.clients.kinds(), []);
/** Un seul type de clients : rien à choisir */
const kinds = computed(() =>
  known.value.length > 1 ? [...known.value, { key: 'both', label: t('Tous') }] : [],
);

const submit = async () => emit('saved', await saveCompetitor(props.competitor, form));
</script>

<template>
  <Dialog
    :title="competitor ? t('Modifier {name}', { name: competitor.name }) : t('Nouveau concurrent')"
    :hint="
      competitor ? undefined : t('Avec son site, je remplis sa fiche pendant que tu continues.')
    "
    :submit-label="competitor ? t('Enregistrer') : t('Ajouter')"
    :disabled="!form.name.trim()"
    :submit="submit"
    @close="emit('close')"
  >
    <Field :label="t('Nom')">
      <input
        v-model="form.name"
        maxlength="80"
        autocomplete="off"
        :placeholder="t('Par exemple : Privateaser')"
        required
      />
    </Field>
    <Field :label="t('Son site (facultatif)')">
      <input
        v-model="form.website"
        maxlength="500"
        inputmode="url"
        autocapitalize="off"
        autocomplete="off"
        placeholder="privateaser.com"
      />
    </Field>
    <Field v-if="kinds.length" :label="t('Pour qui ? (facultatif)')" group>
      <div class="chips" role="group" :aria-label="t('Pour qui ? (facultatif)')">
        <button
          v-for="{ key, label } in kinds"
          :key="key"
          type="button"
          class="chip sm"
          :aria-pressed="form.kind === key"
          @click="form.kind = form.kind === key ? null : key"
        >
          {{ label }}
        </button>
      </div>
    </Field>
  </Dialog>
</template>

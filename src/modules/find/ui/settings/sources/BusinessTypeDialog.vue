<script setup lang="ts">
/** Un type de clients à toi : son nom, les mots qui le trouvent, et comment les bases gratuites l'appellent */
import { reactive } from 'vue';

import { ChipsInput, Fold, FormDialog, UiField } from '../../../../../sdk/components';
import { tr } from '../../../../../sdk/ui';

import type { BusinessType, BusinessTypeInput } from '../../../shared/business-types';

const props = defineProps<{
  /** Absent : un nouveau */
  type: BusinessType | null;
  submit: (input: BusinessTypeInput) => Promise<void>;
}>();
defineEmits<{ close: []; remove: [] }>();

const form = reactive({
  label: props.type?.label ?? '',
  plural: props.type?.plural ?? '',
  words: props.type?.words ?? [],
  osm: props.type?.osm ?? [],
  naf: props.type?.naf ?? [],
  overture: props.type?.overture ?? [],
  google: props.type?.google ?? '',
});
const precise = !!props.type && [form.osm, form.naf, form.overture].some((list) => list.length);

const save = () => props.submit({ ...form, google: form.google.trim() || null });
</script>

<template>
  <FormDialog
    :title="type ? tr('Modifier ce type') : tr('Ajouter un type de clients')"
    :submit-label="type ? tr('Enregistrer') : tr('Ajouter')"
    :disabled="!form.label || !form.plural || !form.words.length"
    :submit="save"
    @close="$emit('close')"
  >
    <div class="fields">
      <UiField :label="tr('Nom')">
        <input
          v-model.trim="form.label"
          maxlength="40"
          autocomplete="off"
          :placeholder="tr('Garage')"
        />
      </UiField>
      <UiField :label="tr('Au pluriel')">
        <input
          v-model.trim="form.plural"
          maxlength="40"
          autocomplete="off"
          :placeholder="tr('Garages')"
        />
      </UiField>
    </div>
    <UiField
      :label="tr('Mots à chercher')"
      :hint="tr('Ceux qu’on lit dans leur nom. Entrée après chacun.')"
      group
    >
      <ChipsInput
        v-model="form.words"
        :label="tr('Mots à chercher')"
        :placeholder="form.words.length ? undefined : tr('garage, carrosserie')"
        :max="10"
      />
    </UiField>
    <Fold small :open="precise" :title="tr('Pour mieux trouver')" :hint="tr('Facultatif')">
      <p class="muted">
        {{
          tr('Comment chaque base les appelle. Sans rien ici, elle cherche tes mots dans les noms.')
        }}
      </p>
      <UiField :label="tr('Tags d’OpenStreetMap')" group>
        <ChipsInput
          v-model="form.osm"
          :label="tr('Tags d’OpenStreetMap')"
          :placeholder="form.osm.length ? undefined : 'shop=car_repair'"
          :max="15"
        />
      </UiField>
      <UiField :label="tr('Codes d’activité français')" group>
        <ChipsInput
          v-model="form.naf"
          :label="tr('Codes d’activité français')"
          :placeholder="form.naf.length ? undefined : '45.20A'"
          :max="15"
        />
      </UiField>
      <UiField :label="tr('Catégories d’Overture')" group>
        <ChipsInput
          v-model="form.overture"
          :label="tr('Catégories d’Overture')"
          :placeholder="form.overture.length ? undefined : 'automotive_repair'"
          :max="30"
        />
      </UiField>
      <UiField :label="tr('Type de Google Maps')">
        <input
          v-model.trim="form.google"
          maxlength="60"
          autocomplete="off"
          placeholder="car_repair"
        />
      </UiField>
    </Fold>
    <button v-if="type" type="button" class="btn danger remove" @click="$emit('remove')">
      {{ tr('Supprimer ce type') }}
    </button>
  </FormDialog>
</template>

<style scoped>
.remove {
  align-self: flex-start;
}
</style>

<script setup lang="ts">
/** A client type of your own: its name, the words that find it, and what the free databases call it */
import { reactive } from 'vue';

import { ChipsInput, Fold, FormDialog, UiField } from '../../../../../sdk/components';
import { tr } from '../../../../../sdk/ui';

import type { BusinessType, BusinessTypeInput } from '../../../shared/business-types';

const props = defineProps<{
  /** Absent: a new one */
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
    :title="type ? tr('Edit this type') : tr('Add a type of client')"
    :submit-label="type ? tr('Save') : tr('Add')"
    :disabled="!form.label || !form.plural || !form.words.length"
    :submit="save"
    @close="$emit('close')"
  >
    <div class="fields">
      <UiField :label="tr('Name')">
        <input
          v-model.trim="form.label"
          maxlength="40"
          autocomplete="off"
          :placeholder="tr('Garage')"
        />
      </UiField>
      <UiField :label="tr('Plural')">
        <input
          v-model.trim="form.plural"
          maxlength="40"
          autocomplete="off"
          :placeholder="tr('Garages')"
        />
      </UiField>
    </div>
    <UiField
      :label="tr('Words to look for')"
      :hint="tr('The ones you read in their name. Press Enter after each one.')"
      group
    >
      <ChipsInput
        v-model="form.words"
        :label="tr('Words to look for')"
        :placeholder="form.words.length ? undefined : tr('garage, body shop')"
        :max="10"
      />
    </UiField>
    <Fold small :open="precise" :title="tr('To find them better')" :hint="tr('Optional')">
      <p class="muted">
        {{
          tr(
            'What each database calls them. With nothing here, it looks for your words in the names.',
          )
        }}
      </p>
      <UiField :label="tr('OpenStreetMap tags')" group>
        <ChipsInput
          v-model="form.osm"
          :label="tr('OpenStreetMap tags')"
          :placeholder="form.osm.length ? undefined : 'shop=car_repair'"
          :max="15"
        />
      </UiField>
      <UiField :label="tr('French activity codes')" group>
        <ChipsInput
          v-model="form.naf"
          :label="tr('French activity codes')"
          :placeholder="form.naf.length ? undefined : '45.20A'"
          :max="15"
        />
      </UiField>
      <UiField :label="tr('Overture categories')" group>
        <ChipsInput
          v-model="form.overture"
          :label="tr('Overture categories')"
          :placeholder="form.overture.length ? undefined : 'automotive_repair'"
          :max="30"
        />
      </UiField>
      <UiField :label="tr('Google Maps type')">
        <input
          v-model.trim="form.google"
          maxlength="60"
          autocomplete="off"
          placeholder="car_repair"
        />
      </UiField>
    </Fold>
    <button v-if="type" type="button" class="btn danger remove" @click="$emit('remove')">
      {{ tr('Delete this type') }}
    </button>
  </FormDialog>
</template>

<style scoped>
.remove {
  align-self: flex-start;
}
</style>

<script setup lang="ts">
/** The three follow-up delays go together: each must follow the previous one */
import { computed, reactive } from 'vue';

import { delaysProblem, type FollowUpDelays } from '../../../shared/follow-up';
import type { SettingsResponse } from '../../../shared/types';
import { tr } from '../../../shared/i18n';
import { api } from '../../api';
import FormDialog from '../../components/FormDialog.vue';
import UiField from '../../components/UiField.vue';

const props = defineProps<{ values: FollowUpDelays; defaults: FollowUpDelays }>();
const emit = defineEmits<{ saved: [response: SettingsResponse]; close: [] }>();

const FIELDS: { key: keyof FollowUpDelays; label: string }[] = [
  { key: 'followUpDays1', label: tr('First follow-up') },
  { key: 'followUpDays2', label: tr('Second follow-up') },
  { key: 'lastMessageDays', label: tr('Last message') },
];
const asText = (delays: FollowUpDelays) => ({
  followUpDays1: String(delays.followUpDays1),
  followUpDays2: String(delays.followUpDays2),
  lastMessageDays: String(delays.lastMessageDays),
});
const form = reactive(asText(props.values));
const initial = computed(() =>
  FIELDS.every(({ key }) => form[key] === String(props.defaults[key])),
);

async function submit(): Promise<void> {
  const delays: FollowUpDelays = {
    followUpDays1: Number(form.followUpDays1),
    followUpDays2: Number(form.followUpDays2),
    lastMessageDays: Number(form.lastMessageDays),
  };
  if (delaysProblem(delays))
    throw new Error(
      tr('Enter days between 1 and 90, each one higher than the one before: 3, 7 then 14.'),
    );
  emit('saved', await api.put<SettingsResponse>('/settings', delays));
}
</script>

<template>
  <FormDialog
    :title="tr('When to follow up')"
    :hint="tr('In days, counted from the first email. A reply stops everything.')"
    :submit-label="tr('Save')"
    :submit="submit"
    @close="emit('close')"
  >
    <div class="fields delays">
      <UiField v-for="field in FIELDS" :key="field.key" :label="field.label">
        <input v-model="form[field.key]" inputmode="numeric" autocomplete="off" />
      </UiField>
    </div>
    <button
      v-if="!initial"
      type="button"
      class="link reset"
      @click="Object.assign(form, asText(defaults))"
    >
      {{
        tr('Go back to {first}, {second} and {last}', {
          first: defaults.followUpDays1,
          second: defaults.followUpDays2,
          last: defaults.lastMessageDays,
        })
      }}
    </button>
  </FormDialog>
</template>

<style scoped>
.delays {
  grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
}

.reset {
  justify-self: start;
  align-self: flex-start;
}
</style>

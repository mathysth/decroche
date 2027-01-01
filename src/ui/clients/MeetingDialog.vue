<script setup lang="ts">
/** Enter a meeting, or fix it: with which client, when, with whom, and the video call link. */
import { computed, reactive, ref } from 'vue';

import { tr } from '../../shared/i18n';
import type { LeadSummary, Meeting } from '../../shared/types';
import FormDialog from '../components/FormDialog.vue';
import UiField from '../components/UiField.vue';
import UiSelect from '../components/ui/UiSelect.vue';
import { fromLocalInput, toLocalInput } from '../format';
import { leadName, leads } from '../leads';
import { readPlace, saveMeeting } from './meetings';
import WhenChips from './WhenChips.vue';

const props = defineProps<{ lead: LeadSummary | null; meeting: Meeting | null }>();
const emit = defineEmits<{ close: [] }>();

const leadId = ref<number | null>(props.lead?.id ?? null);
const lead = computed(
  () => props.lead ?? leads.value.find(({ id }) => id === leadId.value) ?? null,
);
const clients = computed(() =>
  leads.value
    .filter(({ role }) => role !== 'do_not_contact')
    .map((item) => ({ value: item.id, label: leadName(item), hint: item.city ?? undefined }))
    .sort((a, b) => a.label.localeCompare(b.label)),
);

const form = reactive({
  at: toLocalInput(props.meeting?.at ?? null),
  contactName: props.meeting?.contactName ?? '',
  place: props.meeting?.place ?? '',
  note: props.meeting?.note ?? '',
});
/** The people we already know at their place */
const people = computed(() => {
  const { contactName, contactNames = {} } = lead.value ?? {};
  return [
    ...new Set([contactName?.trim(), ...Object.values(contactNames)].filter((name) => !!name)),
  ] as string[];
});

async function submit(): Promise<void> {
  const at = fromLocalInput(form.at);
  if (!lead.value || !at) return;
  await saveMeeting(lead.value, props.meeting, {
    at,
    contactName: form.contactName.trim() || null,
    place: readPlace(form.place),
    note: form.note.trim() || null,
  });
  emit('close');
}
</script>

<template>
  <FormDialog
    :title="
      meeting
        ? tr('Edit the meeting')
        : props.lead
          ? tr('Meeting with {name}', { name: leadName(props.lead) })
          : tr('Add a meeting')
    "
    :submit-label="meeting ? tr('Save') : tr('Add the meeting')"
    :disabled="!lead || !form.at"
    :submit="submit"
    @close="emit('close')"
  >
    <UiField v-if="!props.lead" :label="tr('Client')" group>
      <UiSelect
        v-model="leadId"
        :options="clients"
        searchable
        :placeholder="tr('Choose a client')"
        :aria-label="tr('Client')"
      />
    </UiField>
    <UiField :label="tr('When')" group>
      <WhenChips v-model="form.at" today :label="tr('When')" />
    </UiField>
    <UiField :label="tr('Who with')" group>
      <input
        v-model="form.contactName"
        type="text"
        maxlength="120"
        :aria-label="tr('Who with')"
        :placeholder="tr('Their first and last name')"
      />
      <div v-if="people.length" class="chips people">
        <button
          v-for="person in people"
          :key="person"
          type="button"
          class="chip sm"
          :aria-pressed="form.contactName === person"
          @click="form.contactName = person"
        >
          {{ person }}
        </button>
      </div>
    </UiField>
    <UiField :label="tr('Video call link, or address')">
      <input
        v-model="form.place"
        type="text"
        maxlength="2000"
        :placeholder="tr('Paste the Google Meet link')"
      />
    </UiField>
    <UiField :label="tr('To prepare (optional)')">
      <textarea v-model="form.note" rows="2" maxlength="2000"></textarea>
    </UiField>
  </FormDialog>
</template>

<style scoped>
.people {
  margin-top: 8px;
}
</style>

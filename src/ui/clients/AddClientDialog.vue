<script setup lang="ts">
/**
 * Add a client by hand: paste what you have, each thing goes into its slot. If they are already known, their
 * conversation opens instead of creating a duplicate.
 */
import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';

import { tr } from '../../shared/i18n';
import {
  JOURNEY_HINTS,
  JOURNEY_LABELS,
  NEW_LEAD_JOURNEYS,
  type Journey,
} from '../../shared/outbox';
import type { ImportReport } from '../../shared/types';
import { api } from '../api';
import FormDialog from '../components/FormDialog.vue';
import UiField from '../components/UiField.vue';
import UiSelect from '../components/ui/UiSelect.vue';
import { toast } from '../feedback';
import { loadLeads } from '../leads';
import { refreshSummary } from '../summary';
import { readPasted } from './pasted';

const props = defineProps<{ start?: { name?: string; email?: string } }>();
const emit = defineEmits<{ close: [] }>();
const router = useRouter();

const form = reactive({ name: '', website: '', email: '', phone: '', city: '', ...props.start });
const journey = ref<Journey>('call_first');
const pasted = ref('');
/** A field already filled in by hand is never replaced */
const touched = reactive(new Set(Object.keys(props.start ?? {}) as (keyof typeof form)[]));
function onPaste(): void {
  const found = readPasted(pasted.value);
  for (const key of Object.keys(form) as (keyof typeof form)[])
    if (!touched.has(key)) form[key] = found[key];
}

const JOURNEYS = NEW_LEAD_JOURNEYS.map((value) => ({
  value: value as Journey,
  label: JOURNEY_LABELS[value],
  hint: JOURNEY_HINTS[value],
}));

function open(id: number): void {
  emit('close');
  void router.push(`/clients/${id}`);
}

async function submit(): Promise<void> {
  const row = Object.fromEntries(
    Object.entries(form).map(([key, value]) => [key, value.trim() || null]),
  );
  const report = await api.post<ImportReport>('/import/rows', {
    rows: [row],
    autoCollect: true,
    journey: journey.value,
  });
  const created = report.created[0];
  const known = report.duplicates[0];
  if (created) {
    await loadLeads();
    void refreshSummary();
    toast(
      form.website.trim()
        ? tr('{name} is added, I’m reading their website', { name: created.label })
        : tr('{name} is added', { name: created.label }),
    );
    open(created.id);
  } else if (known?.id) {
    toast(tr('You already have them: here is the conversation'), 'info');
    open(known.id);
  } else if (known) throw new Error(tr('Someone else is already on it.'));
  else if (report.blocked.length)
    throw new Error(tr('They are on “Do not contact”: we don’t call them any more.'));
  else throw new Error(tr('I need at least a name, a website, an email or a valid phone number.'));
}
</script>

<template>
  <FormDialog
    :title="tr('Add a client')"
    :submit-label="tr('Add')"
    :disabled="!Object.values(form).some((value) => value.trim())"
    :submit="submit"
    @close="emit('close')"
  >
    <UiField :label="tr('Paste what you have, I’ll sort it')">
      <textarea
        v-model="pasted"
        rows="3"
        :placeholder="tr('Name, website, phone, address, in any order')"
        @input="onPaste"
      ></textarea>
    </UiField>
    <div class="fields">
      <UiField :label="tr('Name')"
        ><input v-model="form.name" type="text" @input="touched.add('name')"
      /></UiField>
      <UiField :label="tr('Phone')"
        ><input v-model="form.phone" type="tel" @input="touched.add('phone')"
      /></UiField>
      <UiField :label="tr('Website')"
        ><input v-model="form.website" type="text" @input="touched.add('website')"
      /></UiField>
      <UiField :label="tr('Email')"
        ><input v-model="form.email" type="text" @input="touched.add('email')"
      /></UiField>
      <UiField :label="tr('City')"
        ><input v-model="form.city" type="text" @input="touched.add('city')"
      /></UiField>
      <UiField :label="tr('To start with')" group>
        <UiSelect
          v-model="journey"
          :options="JOURNEYS"
          :searchable="false"
          :aria-label="tr('To start with')"
        />
      </UiField>
    </div>
  </FormDialog>
</template>

<style scoped>
.fields {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

@media (max-width: 480px) {
  .fields {
    grid-template-columns: 1fr;
  }
}
</style>

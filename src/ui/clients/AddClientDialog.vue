<script setup lang="ts">
/**
 * Ajouter un client à la main : on colle ce qu'on a, chaque chose se range dans sa case. S'il est déjà connu, on ouvre sa
 * conversation au lieu de créer un doublon.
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
/** Une case déjà remplie à la main n'est jamais remplacée */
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
        ? tr('{name} est ajouté, je lis son site', { name: created.label })
        : tr('{name} est ajouté', { name: created.label }),
    );
    open(created.id);
  } else if (known?.id) {
    toast(tr('Tu l’as déjà : voilà sa conversation'), 'info');
    open(known.id);
  } else if (known) throw new Error(tr('Quelqu’un d’autre le suit déjà.'));
  else if (report.blocked.length)
    throw new Error(tr('Il est dans « Ne plus contacter » : on ne l’appelle plus.'));
  else throw new Error(tr('Il me faut au moins un nom, un site, un e-mail ou un numéro valable.'));
}
</script>

<template>
  <FormDialog
    :title="tr('Ajouter un client')"
    :submit-label="tr('Ajouter')"
    :disabled="!Object.values(form).some((value) => value.trim())"
    :submit="submit"
    @close="emit('close')"
  >
    <UiField :label="tr('Colle ce que tu as, je range')">
      <textarea
        v-model="pasted"
        rows="3"
        :placeholder="tr('Nom, site, numéro, adresse, dans n’importe quel ordre')"
        @input="onPaste"
      ></textarea>
    </UiField>
    <div class="fields">
      <UiField :label="tr('Nom')"
        ><input v-model="form.name" type="text" @input="touched.add('name')"
      /></UiField>
      <UiField :label="tr('Téléphone')"
        ><input v-model="form.phone" type="tel" @input="touched.add('phone')"
      /></UiField>
      <UiField :label="tr('Site internet')"
        ><input v-model="form.website" type="text" @input="touched.add('website')"
      /></UiField>
      <UiField :label="tr('E-mail')"
        ><input v-model="form.email" type="text" @input="touched.add('email')"
      /></UiField>
      <UiField :label="tr('Ville')"
        ><input v-model="form.city" type="text" @input="touched.add('city')"
      /></UiField>
      <UiField :label="tr('Pour commencer')" group>
        <UiSelect
          v-model="journey"
          :options="JOURNEYS"
          :searchable="false"
          :aria-label="tr('Pour commencer')"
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

<script setup lang="ts">
/** Quelqu'un repéré chez ce concurrent : il devient un client à appeler, rattaché à lui */
import { reactive } from 'vue';

import { FormDialog, UiField } from '../../../sdk/components';
import { api, loadLeads, toast, tr } from '../../../sdk/ui';

import type { CompetitorDetail } from '../shared/competitors';

const props = defineProps<{ competitor: CompetitorDetail }>();
const emit = defineEmits<{ saved: [detail: CompetitorDetail]; close: [] }>();

const form = reactive({ name: '', city: '', website: '', phone: '', listingUrl: '' });

async function submit(): Promise<void> {
  const name = form.name.trim();
  const detail = await api.post<CompetitorDetail & { leadId: number }>(
    `/modules/competitors/${props.competitor.id}/clients`,
    {
      name,
      city: form.city.trim() || null,
      website: form.website.trim() || null,
      phone: form.phone.trim() || null,
      listingUrl: form.listingUrl.trim() || null,
    },
  );
  void loadLeads();
  toast(tr('{name} est ajouté', { name }), 'ok', undefined, {
    label: tr('Ouvrir'),
    to: `/clients/${detail.leadId}`,
  });
  emit('saved', detail);
}
</script>

<template>
  <FormDialog
    :title="tr('Un client de {name}', { name: competitor.name })"
    :hint="tr('Si tu l’as déjà, il est seulement rattaché à {name}.', { name: competitor.name })"
    :submit-label="tr('Ajouter')"
    :disabled="!form.name.trim()"
    :submit="submit"
    @close="emit('close')"
  >
    <UiField :label="tr('Nom')">
      <input v-model="form.name" maxlength="200" autocomplete="off" required />
    </UiField>
    <div class="fields">
      <UiField :label="tr('Ville (facultatif)')">
        <input v-model="form.city" maxlength="200" autocomplete="off" />
      </UiField>
      <UiField :label="tr('Téléphone (facultatif)')">
        <input v-model="form.phone" type="tel" maxlength="60" autocomplete="off" />
      </UiField>
    </div>
    <UiField :label="tr('Son site (facultatif)')">
      <input v-model="form.website" inputmode="url" maxlength="500" autocomplete="off" />
    </UiField>
    <UiField
      :label="tr('Sa page chez {name} (facultatif)', { name: competitor.name })"
      :hint="tr('Gardée dans ses notes.')"
    >
      <input v-model="form.listingUrl" inputmode="url" maxlength="500" autocomplete="off" />
    </UiField>
  </FormDialog>
</template>

<style scoped>
.fields {
  grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr));
}
</style>

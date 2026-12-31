<script setup lang="ts">
/** Coordonnées imprimées sur les devis, à remplir une fois */
import { reactive } from 'vue';

import { tr } from '../../../shared/i18n';
import type { QuoteSeller } from '../../../shared/sales';
import { api } from '../../api';
import FormDialog from '../FormDialog.vue';
import UiField from '../UiField.vue';

const props = defineProps<{ seller: QuoteSeller }>();
const emit = defineEmits<{ saved: [seller: QuoteSeller]; close: [] }>();

const form = reactive({ ...props.seller });
async function submit(): Promise<void> {
  emit('saved', await api.put<QuoteSeller>('/sales/seller', form));
}
</script>

<template>
  <FormDialog
    :title="tr('Mes coordonnées')"
    :hint="tr('Imprimées sur tes prochains devis. Ceux déjà créés ne changent pas.')"
    :submit-label="tr('Enregistrer')"
    :disabled="!form.name.trim() || !form.address.trim() || !form.siret.trim()"
    :submit="submit"
    wide
    @close="emit('close')"
  >
    <div class="fields">
      <UiField :label="tr('Nom')"><input v-model="form.name" maxlength="200" required /></UiField>
      <UiField :label="tr('Forme juridique')">
        <input v-model="form.legalForm" maxlength="200" />
      </UiField>
      <UiField :label="tr('Adresse')" wide>
        <textarea
          v-model="form.address"
          rows="2"
          maxlength="500"
          :placeholder="tr('Rue, code postal et ville')"
          required
        ></textarea>
      </UiField>
      <UiField :label="tr('SIRET')"><input v-model="form.siret" maxlength="40" required /></UiField>
      <UiField :label="tr('Téléphone (facultatif)')">
        <input v-model="form.phone" type="tel" maxlength="60" />
      </UiField>
      <UiField :label="tr('E-mail')"
        ><input v-model="form.email" type="email" maxlength="200"
      /></UiField>
      <UiField :label="tr('Mention de TVA')"
        ><input v-model="form.vatNote" maxlength="300"
      /></UiField>
    </div>
  </FormDialog>
</template>

<style scoped>
.fields {
  grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr));
}
</style>

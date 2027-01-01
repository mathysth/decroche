<script setup lang="ts">
/** Contact details printed on quotes, to fill in once */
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
    :title="tr('My details')"
    :hint="tr('Printed on your next quotes. Those already created don’t change.')"
    :submit-label="tr('Save')"
    :disabled="!form.name.trim() || !form.address.trim() || !form.siret.trim()"
    :submit="submit"
    wide
    @close="emit('close')"
  >
    <div class="fields">
      <UiField :label="tr('Name')"><input v-model="form.name" maxlength="200" required /></UiField>
      <UiField :label="tr('Legal form')">
        <input v-model="form.legalForm" maxlength="200" />
      </UiField>
      <UiField :label="tr('Address')" wide>
        <textarea
          v-model="form.address"
          rows="2"
          maxlength="500"
          :placeholder="tr('Street, postcode and city')"
          required
        ></textarea>
      </UiField>
      <UiField :label="tr('SIRET')"><input v-model="form.siret" maxlength="40" required /></UiField>
      <UiField :label="tr('Phone (optional)')">
        <input v-model="form.phone" type="tel" maxlength="60" />
      </UiField>
      <UiField :label="tr('Email')"
        ><input v-model="form.email" type="email" maxlength="200"
      /></UiField>
      <UiField :label="tr('VAT notice')"><input v-model="form.vatNote" maxlength="300" /></UiField>
    </div>
  </FormDialog>
</template>

<style scoped>
.fields {
  grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr));
}
</style>

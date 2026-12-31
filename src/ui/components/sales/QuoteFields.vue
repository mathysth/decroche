<script setup lang="ts">
import { tr } from '../../../shared/i18n';
import UiField from '../UiField.vue';
import type { QuoteDraft } from './quote-draft';

const form = defineModel<QuoteDraft>({ required: true });
</script>

<template>
  <div class="qs-facts">
    <UiField :label="tr('Client')"
      ><input v-model="form.name" placeholder=" " maxlength="200" required
    /></UiField>
    <UiField :label="tr('SIRET (facultatif)')"
      ><input v-model="form.siret" placeholder=" " maxlength="40"
    /></UiField>
    <UiField :label="tr('Adresse')" wide>
      <textarea v-model="form.address" placeholder=" " rows="2" maxlength="500"></textarea>
    </UiField>
    <UiField :label="tr('E-mail (facultatif)')">
      <input v-model="form.email" placeholder=" " type="email" maxlength="200" />
    </UiField>
  </div>
</template>

<script setup lang="ts">
/** Give someone a new password: their open sessions are closed */
import { ref } from 'vue';

import type { AccountPasswordResult, AccountView } from '../../../shared/accounts';
import { tr } from '../../../shared/i18n';
import { api } from '../../api';
import FormDialog from '../../components/FormDialog.vue';
import UiField from '../../components/UiField.vue';

const props = defineProps<{ person: AccountView }>();
const emit = defineEmits<{ changed: [result: AccountPasswordResult]; close: [] }>();

const password = ref('');

async function submit(): Promise<void> {
  if (password.value && password.value.length < 12)
    throw new Error(tr('It needs at least 12 characters.'));
  const result = await api.post<AccountPasswordResult>(`/accounts/${props.person.id}/password`, {
    password: password.value || null,
  });
  emit('changed', result);
}
</script>

<template>
  <FormDialog
    :title="tr('New password for {name}', { name: person.name })"
    :hint="tr('The old one stops working, and they’ll have to log in again everywhere.')"
    :submit-label="tr('Change')"
    :submit="submit"
    @close="emit('close')"
  >
    <UiField
      :label="tr('Password')"
      :hint="tr('Leave it empty and we’ll create one. Otherwise, at least 12 characters.')"
    >
      <input v-model="password" maxlength="200" autocomplete="off" />
    </UiField>
  </FormDialog>
</template>

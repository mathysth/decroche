<script setup lang="ts">
/** Add someone to the team: without a chosen password, the server creates one, shown only once */
import { reactive } from 'vue';

import type { AccountPasswordResult, UserRole } from '../../../shared/accounts';
import { tr } from '../../../shared/i18n';
import { api } from '../../api';
import FormDialog from '../../components/FormDialog.vue';
import UiField from '../../components/UiField.vue';
import UiRadioGroup from '../../components/ui/UiRadioGroup.vue';

const emit = defineEmits<{ added: [result: AccountPasswordResult]; close: [] }>();

const ROLES: { value: UserRole; label: string; hint: string }[] = [
  {
    value: 'sales',
    label: tr('Salesperson'),
    hint: tr('Their own clients, searches and sales'),
  },
  { value: 'admin', label: tr('Administrator'), hint: tr('Everything, including the settings') },
];
const form = reactive<{ name: string; email: string; role: UserRole; password: string }>({
  name: '',
  email: '',
  role: 'sales',
  password: '',
});

async function submit(): Promise<void> {
  if (form.password && form.password.length < 12)
    throw new Error(tr('It needs at least 12 characters.'));
  const result = await api.post<AccountPasswordResult>('/accounts', {
    ...form,
    password: form.password || null,
  });
  emit('added', result);
}
</script>

<template>
  <FormDialog
    :title="tr('Add someone')"
    :submit-label="tr('Add')"
    :disabled="!form.name.trim() || !form.email.trim()"
    :submit="submit"
    @close="emit('close')"
  >
    <UiField :label="tr('Name')">
      <input v-model="form.name" maxlength="120" autocomplete="off" />
    </UiField>
    <UiField :label="tr('Email')" :hint="tr('To log in')">
      <input v-model="form.email" type="email" maxlength="254" autocomplete="off" />
    </UiField>
    <UiField :label="tr('Role')" group>
      <UiRadioGroup v-model="form.role" :options="ROLES" :label="tr('Role')" />
    </UiField>
    <UiField
      :label="tr('Password')"
      :hint="tr('Leave it empty and we’ll create one. Otherwise, at least 12 characters.')"
    >
      <input v-model="form.password" maxlength="200" autocomplete="off" />
    </UiField>
  </FormDialog>
</template>

<script setup lang="ts">
/** Ajouter quelqu'un à l'équipe : sans mot de passe choisi, le serveur en crée un, montré une seule fois */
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
    label: tr('Commercial'),
    hint: tr('Ses clients, ses recherches, ses ventes'),
  },
  { value: 'admin', label: tr('Administrateur'), hint: tr('Tout, y compris les réglages') },
];
const form = reactive<{ name: string; email: string; role: UserRole; password: string }>({
  name: '',
  email: '',
  role: 'sales',
  password: '',
});

async function submit(): Promise<void> {
  if (form.password && form.password.length < 12)
    throw new Error(tr('Il faut 12 caractères au moins.'));
  const result = await api.post<AccountPasswordResult>('/accounts', {
    ...form,
    password: form.password || null,
  });
  emit('added', result);
}
</script>

<template>
  <FormDialog
    :title="tr('Ajouter quelqu’un')"
    :submit-label="tr('Ajouter')"
    :disabled="!form.name.trim() || !form.email.trim()"
    :submit="submit"
    @close="emit('close')"
  >
    <UiField :label="tr('Nom')">
      <input v-model="form.name" maxlength="120" autocomplete="off" />
    </UiField>
    <UiField :label="tr('E-mail')" :hint="tr('Pour se connecter')">
      <input v-model="form.email" type="email" maxlength="254" autocomplete="off" />
    </UiField>
    <UiField :label="tr('Rôle')" group>
      <UiRadioGroup v-model="form.role" :options="ROLES" :label="tr('Rôle')" />
    </UiField>
    <UiField
      :label="tr('Mot de passe')"
      :hint="tr('Laisse vide, on en crée un. Sinon, 12 caractères au moins.')"
    >
      <input v-model="form.password" maxlength="200" autocomplete="off" />
    </UiField>
  </FormDialog>
</template>

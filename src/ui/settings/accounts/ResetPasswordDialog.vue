<script setup lang="ts">
/** Donner un nouveau mot de passe à quelqu'un : ses sessions ouvertes se ferment */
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
    throw new Error(tr('Il faut 12 caractères au moins.'));
  const result = await api.post<AccountPasswordResult>(`/accounts/${props.person.id}/password`, {
    password: password.value || null,
  });
  emit('changed', result);
}
</script>

<template>
  <FormDialog
    :title="tr('Nouveau mot de passe pour {name}', { name: person.name })"
    :hint="tr('L’ancien ne marche plus, et il faudra se reconnecter partout.')"
    :submit-label="tr('Changer')"
    :submit="submit"
    @close="emit('close')"
  >
    <UiField
      :label="tr('Mot de passe')"
      :hint="tr('Laisse vide, on en crée un. Sinon, 12 caractères au moins.')"
    >
      <input v-model="password" maxlength="200" autocomplete="off" />
    </UiField>
  </FormDialog>
</template>

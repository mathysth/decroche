<script setup lang="ts">
/** Changer son propre mot de passe : cette session reste ouverte, les autres se ferment */
import { computed, reactive } from 'vue';

import { tr } from '../../../shared/i18n';
import { api } from '../../api';
import FormDialog from '../../components/FormDialog.vue';
import UiField from '../../components/UiField.vue';
import { toast } from '../../feedback';

const emit = defineEmits<{ close: [] }>();

const form = reactive({ current: '', next: '', again: '' });
const incomplete = computed(() => !form.current || !form.next || !form.again);

async function submit(): Promise<void> {
  if (form.next.length < 12) throw new Error(tr('Il faut 12 caractères au moins.'));
  if (form.next !== form.again)
    throw new Error(tr('Tu n’as pas tapé deux fois le même mot de passe.'));
  await api.post('/auth/password', { currentPassword: form.current, newPassword: form.next });
  toast(tr('Mot de passe changé'));
  emit('close');
}
</script>

<template>
  <FormDialog
    :title="tr('Changer ton mot de passe')"
    :hint="tr('Cet appareil reste connecté. Sur les autres, il faudra te reconnecter.')"
    :submit-label="tr('Changer')"
    :disabled="incomplete"
    :submit="submit"
    @close="emit('close')"
  >
    <UiField :label="tr('Celui d’aujourd’hui')">
      <input v-model="form.current" type="password" autocomplete="current-password" />
    </UiField>
    <UiField :label="tr('Le nouveau')" :hint="tr('12 caractères au moins')">
      <input v-model="form.next" type="password" maxlength="200" autocomplete="new-password" />
    </UiField>
    <UiField :label="tr('Le nouveau, encore une fois')">
      <input v-model="form.again" type="password" maxlength="200" autocomplete="new-password" />
    </UiField>
  </FormDialog>
</template>

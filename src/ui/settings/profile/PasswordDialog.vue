<script setup lang="ts">
/** Change your own password: this session stays open, the others are closed */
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
  if (form.next.length < 12) throw new Error(tr('It needs at least 12 characters.'));
  if (form.next !== form.again) throw new Error(tr('The two new passwords don’t match.'));
  await api.post('/auth/password', { currentPassword: form.current, newPassword: form.next });
  toast(tr('Password changed'));
  emit('close');
}
</script>

<template>
  <FormDialog
    :title="tr('Change your password')"
    :hint="tr('This device stays logged in. On the others, you’ll have to log in again.')"
    :submit-label="tr('Change')"
    :disabled="incomplete"
    :submit="submit"
    @close="emit('close')"
  >
    <UiField :label="tr('Current password')">
      <input v-model="form.current" type="password" autocomplete="current-password" />
    </UiField>
    <UiField :label="tr('New password')" :hint="tr('At least 12 characters')">
      <input v-model="form.next" type="password" maxlength="200" autocomplete="new-password" />
    </UiField>
    <UiField :label="tr('New password, once more')">
      <input v-model="form.again" type="password" maxlength="200" autocomplete="new-password" />
    </UiField>
  </FormDialog>
</template>

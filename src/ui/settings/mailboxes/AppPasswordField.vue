<script setup lang="ts">
/** Mailbox password, always masked; with Google, an app password */
import type { MailboxProvider } from '../../../shared/outbox';
import { tr } from '../../../shared/i18n';
import UiField from '../../components/UiField.vue';

defineProps<{ provider: MailboxProvider }>();
const password = defineModel<string>({ required: true });
</script>

<template>
  <UiField
    :label="provider === 'google' ? tr('App password') : tr('Password')"
    :hint="
      provider === 'hostinger'
        ? tr('The one for this address, same as in webmail. Not your Hostinger account password.')
        : tr(
            '16 letters, given by Inboxkit or created in the mailbox’s Google account. It’s not the password you use to open the mailbox.',
          )
    "
  >
    <input
      v-model="password"
      type="password"
      minlength="8"
      maxlength="200"
      autocomplete="new-password"
      required
    />
  </UiField>
</template>

<script setup lang="ts">
/** Mot de passe de la boîte, toujours masqué ; chez Google, un mot de passe d'application */
import type { MailboxProvider } from '../../../shared/outbox';
import { tr } from '../../../shared/i18n';
import UiField from '../../components/UiField.vue';

defineProps<{ provider: MailboxProvider }>();
const password = defineModel<string>({ required: true });
</script>

<template>
  <UiField
    :label="provider === 'google' ? tr('Mot de passe d’application') : tr('Mot de passe')"
    :hint="
      provider === 'hostinger'
        ? tr(
            'Celui de cette adresse, le même que sur le webmail. Pas celui de ton compte Hostinger.',
          )
        : tr(
            '16 lettres, données par Inboxkit ou créées dans le compte Google de la boîte. Ce n’est pas le mot de passe de la messagerie.',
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

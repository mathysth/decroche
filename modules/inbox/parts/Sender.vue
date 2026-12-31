<script setup>
/** De quelle adresse on écrit ; rien à choisir s'il n'y en a qu'une */
import { t } from 'decroche';

defineProps({ addresses: { type: Array, required: true } });
const from = defineModel({ type: Number, default: null });
</script>

<template>
  <Select
    v-if="addresses.length > 1"
    v-model="from"
    :options="
      addresses.map(({ id, address, displayName }) => ({
        value: id,
        label: address,
        hint: displayName,
      }))
    "
    variant="bare"
    size="sm"
    :aria-label="t('Adresse d’envoi')"
  />
</template>

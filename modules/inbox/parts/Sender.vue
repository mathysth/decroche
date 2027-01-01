<script setup>
/** Which address we write from; nothing to choose when there is only one */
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
    :aria-label="t('Sending address')"
  />
</template>

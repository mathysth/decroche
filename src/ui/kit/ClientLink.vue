<script setup lang="ts">
import { tr } from '../../shared/i18n';
import { go } from './host';

defineProps<{ id: number | null | undefined; name?: string | null }>();
</script>

<template>
  <button v-if="id" type="button" class="link" @click.stop="go(`/clients/${id}`)">
    {{ name || tr('Client {id}', { id }) }}
  </button>
  <span v-else>{{ name }}</span>
</template>

<style scoped>
.link {
  text-align: left;
}
</style>

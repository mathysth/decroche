<script setup lang="ts">
/** A single field at the top of the list: typing searches, and “Add” creates what is not there yet */
import { tr } from '../../../shared/i18n';

defineProps<{ label: string; canAdd: boolean; maxlength?: number }>();
const text = defineModel<string>({ required: true });
const emit = defineEmits<{ add: [] }>();
</script>

<template>
  <form class="find" @submit.prevent="canAdd && emit('add')">
    <div class="row nowrap">
      <input
        v-model="text"
        type="search"
        autocomplete="off"
        :placeholder="label"
        :aria-label="label"
        :maxlength="maxlength"
      />
      <button type="submit" class="btn primary" :disabled="!canAdd">{{ tr('Ajouter') }}</button>
    </div>
    <slot></slot>
  </form>
</template>

<style scoped>
.find {
  display: grid;
  gap: var(--s4);
  margin-bottom: var(--s5);
}
</style>

<script setup lang="ts">
/** A number and what it counts in the same field: “40 people”, “25 m²”, “45 €” */
const value = defineModel<string>({ required: true });
defineProps<{ unit: string; invalid: boolean }>();
defineOptions({ inheritAttrs: false });
</script>

<template>
  <span class="unit-input">
    <input
      v-bind="$attrs"
      v-model="value"
      inputmode="decimal"
      autocomplete="off"
      :aria-invalid="invalid"
    />
    <span aria-hidden="true">{{ unit }}</span>
  </span>
</template>

<style scoped>
.unit-input {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding-right: 14px;
  border-radius: var(--r);
  background: var(--field-bg);
}

.unit-input:focus-within {
  outline: 2px solid var(--text);
  outline-offset: -2px;
}

/* Refused: the app.css outline, around the number and its unit */
.unit-input:has([aria-invalid='true']:not(:focus)) {
  outline: 1.5px solid var(--danger);
  outline-offset: -1.5px;
}

.unit-input input {
  flex: 1;
  background-color: transparent;
  outline: none;
}

.unit-input input:not([aria-invalid='true']) {
  padding-right: 0;
}

span > span {
  flex: none;
  color: var(--muted);
}
</style>

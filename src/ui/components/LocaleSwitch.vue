<script setup lang="ts">
/** Choice of interface language: menu and sign-in page; the page reloads */
import { currentLocale, tr } from '../../shared/i18n';
import { changeLocale, LOCALE_OPTIONS } from '../i18n';

const current = currentLocale();
</script>

<template>
  <div class="segmented" role="group" :aria-label="tr('Langue de l’interface')">
    <button
      v-for="option in LOCALE_OPTIONS"
      :key="option.value"
      type="button"
      :lang="option.value"
      :aria-pressed="option.value === current"
      @click="changeLocale(option.value)"
    >
      {{ option.label }}
    </button>
  </div>
</template>

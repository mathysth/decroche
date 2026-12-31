<script setup lang="ts">
/** Choix de la langue de l'interface : menu et page de connexion ; la page se recharge */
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

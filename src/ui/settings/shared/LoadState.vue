<script setup lang="ts">
/** Chargement et erreur d'une page de réglages. Une relecture ratée le dit sans effacer ce qui est déjà affiché. */
import Icon from '../../components/Icon.vue';
import { tr } from '../../../shared/i18n';

defineProps<{ ready: boolean; error: string | null }>();
defineEmits<{ retry: [] }>();
</script>

<template>
  <p v-if="error" class="notice danger" role="alert">
    <Icon name="alert" :size="16" />
    <span class="grow">{{ error }}</span>
    <button type="button" class="link" @click="$emit('retry')">{{ tr('Réessayer') }}</button>
  </p>
  <div v-else-if="!ready" class="cells" aria-busy="true" :aria-label="tr('Chargement…')">
    <div v-for="width in ['42%', '30%', '36%']" :key="width" class="cell">
      <span class="skeleton" :style="{ width }"></span>
    </div>
  </div>
  <slot v-if="ready"></slot>
</template>

<style scoped>
.notice {
  margin-bottom: var(--s5);
}
</style>

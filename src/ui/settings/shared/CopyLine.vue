<script setup lang="ts">
/** Une ligne à copier telle quelle : commande, ou réglage à coller sur le serveur */
import Icon from '../../components/Icon.vue';
import { copyText } from '../../feedback';
import { tr } from '../../../shared/i18n';

defineProps<{ text: string }>();
</script>

<template>
  <div class="line">
    <code>{{ text }}</code>
    <button type="button" class="btn" @click="copyText(text, tr('Copié'))">
      <Icon name="copy" :size="16" />{{ tr('Copier') }}
    </button>
  </div>
</template>

<style scoped>
.line {
  display: flex;
  align-items: center;
  gap: var(--s3);
}

code {
  flex: 1;
  min-width: 0;
  padding: 9px 12px;
  overflow-wrap: anywhere;
  border-radius: var(--r-sm);
  background: var(--field-bg);
  white-space: pre-wrap;
}
</style>

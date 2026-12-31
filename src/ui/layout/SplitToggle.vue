<script setup lang="ts">
/** Replie la liste d'une page à deux colonnes, parmi les outils du menu */
import { tr } from '../../shared/i18n';
import Icon from '../components/Icon.vue';
import { PHONE_QUERY, useMediaQuery } from '../viewport';

import { panelControl } from './layout';

defineProps<{ controls?: string }>();
const collapsed = defineModel<boolean>({ required: true });
const phone = useMediaQuery(PHONE_QUERY);
</script>

<template>
  <Teleport v-if="panelControl && !phone" :to="panelControl">
    <button
      type="button"
      class="split-toggle"
      :aria-controls="controls"
      :aria-expanded="!collapsed"
      :aria-label="collapsed ? tr('Afficher le panneau') : tr('Replier le panneau')"
      :title="collapsed ? tr('Afficher le panneau') : tr('Replier le panneau')"
      @click="collapsed = !collapsed"
    >
      <Icon name="panelLeft" :size="20" />
    </button>
  </Teleport>
</template>

<style scoped>
.split-toggle {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  border-radius: 14px;
  background: none;
  color: var(--muted);
  cursor: pointer;
  transition:
    color var(--t-fast) var(--ease),
    background-color var(--t-fast) var(--ease);
}

.split-toggle:hover,
.split-toggle[aria-expanded='true'] {
  background: var(--sunken);
  color: var(--text);
}
</style>

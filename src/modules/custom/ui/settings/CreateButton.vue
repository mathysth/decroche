<script setup lang="ts">
/** En haut de Réglages → Modules */
import { Icon } from '../../../../sdk/components';
import { isModuleOn, tr } from '../../../../sdk/ui';

import { NEW_PAGE } from '../modules';
</script>

<template>
  <!-- Le créateur de modules a le sien, et mène ici -->
  <RouterLink v-if="!isModuleOn('builder')" :to="NEW_PAGE" class="btn primary"
    ><Icon name="plus" :size="17" />{{ tr('Créer un module') }}</RouterLink
  >
</template>

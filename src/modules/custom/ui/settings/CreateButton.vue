<script setup lang="ts">
/** En haut de Réglages → Modules */
import { Icon } from '../../../../sdk/components';
import { tr } from '../../../../sdk/ui';

import { NEW_PAGE } from '../modules';
</script>

<template>
  <RouterLink :to="NEW_PAGE" class="btn primary"
    ><Icon name="plus" :size="17" />{{ tr('Créer un module') }}</RouterLink
  >
</template>

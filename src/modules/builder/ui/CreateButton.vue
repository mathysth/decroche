<script setup lang="ts">
/** At the top of Settings → Modules */
import { Icon } from '../../../sdk/components';
import { tr } from '../../../sdk/ui';

import { NEW_PAGE } from './apps';
</script>

<template>
  <RouterLink :to="NEW_PAGE" class="btn primary"
    ><Icon name="plus" :size="17" />{{ tr('Créer un module') }}</RouterLink
  >
</template>

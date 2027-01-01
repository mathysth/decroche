<script setup lang="ts">
/** /clients/import: add a whole list at once */
import { onUnmounted } from 'vue';

import { tr } from '../../../shared/i18n';
import { setPane } from '../../layout/layout';
import ImportPane from './ImportPane.vue';

/** On phones, the page takes the full screen: the bottom menu hides */
const id = Symbol('import');
setPane(id, true);
onUnmounted(() => setPane(id, false));
</script>

<template>
  <div class="pane">
    <ImportPane back="/clients" :back-label="tr('Retour aux clients')" />
  </div>
</template>

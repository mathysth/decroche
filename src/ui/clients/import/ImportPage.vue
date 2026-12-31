<script setup lang="ts">
/** /clients/import : ajouter toute une liste d'un coup */
import { onUnmounted } from 'vue';

import { tr } from '../../../shared/i18n';
import { setPane } from '../../layout/layout';
import ImportPane from './ImportPane.vue';

/** Sur téléphone, la page prend tout l'écran : le menu du bas se cache */
const id = Symbol('import');
setPane(id, true);
onUnmounted(() => setPane(id, false));
</script>

<template>
  <div class="pane">
    <ImportPane back="/clients" :back-label="tr('Retour aux clients')" />
  </div>
</template>

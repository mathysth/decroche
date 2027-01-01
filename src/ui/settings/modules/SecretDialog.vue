<script setup lang="ts">
/** A remote module's secret: shown only once, it signs everything sent to it */
import { tr } from '../../../shared/i18n';
import FormDialog from '../../components/FormDialog.vue';
import CopyLine from '../shared/CopyLine.vue';

defineProps<{ secret: string }>();
const emit = defineEmits<{ close: [] }>();
const done = async () => emit('close');
</script>

<template>
  <FormDialog
    :title="tr('Son secret')"
    :hint="
      tr(
        'Colle-le dans la configuration du module : il vérifie avec que les appels viennent bien d’ici. Je ne le remontrerai pas.',
      )
    "
    :submit-label="tr('C’est fait')"
    :submit="done"
    @close="emit('close')"
  >
    <CopyLine :text="secret" />
  </FormDialog>
</template>

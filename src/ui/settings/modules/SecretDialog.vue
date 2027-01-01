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
    :title="tr('Its secret')"
    :hint="
      tr(
        'Paste it into the module’s configuration: it uses it to check that calls really come from here. I won’t show it again.',
      )
    "
    :submit-label="tr('It’s done')"
    :submit="done"
    @close="emit('close')"
  >
    <CopyLine :text="secret" />
  </FormDialog>
</template>

<script setup lang="ts">
/** Le nom et l'icône d'une page du menu */
import { ref } from 'vue';

import { tr } from '../../../shared/i18n';
import { LAYOUT_LABEL_MAX, type LayoutOwner } from '../../../shared/layout';
import FormDialog from '../../components/FormDialog.vue';
import type { IconName } from '../../components/Icon.vue';
import UiField from '../../components/UiField.vue';
import type { MenuPage } from '../menu';
import { dressPage } from './edit';
import IconPicker from './IconPicker.vue';

const props = defineProps<{ owner: LayoutOwner; page: MenuPage }>();
const emit = defineEmits<{ close: [] }>();

const label = ref(props.page.label);
const icon = ref<IconName>(props.page.icon);

async function submit(): Promise<void> {
  dressPage(props.owner, props.page, {
    label: label.value.trim(),
    icon: icon.value === props.page.originalIcon ? undefined : icon.value,
  });
  emit('close');
}
</script>

<template>
  <FormDialog
    :title="tr('Nom et icône')"
    :submit-label="tr('Enregistrer')"
    :submit="submit"
    @close="emit('close')"
  >
    <UiField
      :label="tr('Nom')"
      :hint="
        label.trim() === page.original
          ? undefined
          : tr('« {name} » au départ. Laisse vide pour le reprendre.', { name: page.original })
      "
    >
      <input v-model="label" type="text" :maxlength="LAYOUT_LABEL_MAX" />
    </UiField>
    <IconPicker v-model="icon" :label="tr('Icône')" />
  </FormDialog>
</template>

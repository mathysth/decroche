<script setup lang="ts">
/** The name and icon of a menu page */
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
    :title="tr('Name and icon')"
    :submit-label="tr('Save')"
    :submit="submit"
    @close="emit('close')"
  >
    <UiField
      :label="tr('Name')"
      :hint="
        label.trim() === page.original
          ? undefined
          : tr('“{name}” originally. Leave empty to go back to it.', { name: page.original })
      "
    >
      <input v-model="label" type="text" :maxlength="LAYOUT_LABEL_MAX" />
    </UiField>
    <IconPicker v-model="icon" :label="tr('Icon')" />
  </FormDialog>
</template>

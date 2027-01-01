<script setup lang="ts">
/** A field to fill in client by client, such as “Website link”: its name, and what goes in it */
import { computed, ref } from 'vue';

import {
  PRODUCT_FIELD_TYPE_LABELS,
  PRODUCT_FIELD_TYPES,
  type Product,
  type ProductField,
  type ProductFieldType,
} from '../../../shared/sales';
import { quoted, tr } from '../../../shared/i18n';
import FormDialog from '../../components/FormDialog.vue';
import UiField from '../../components/UiField.vue';
import { fold } from '../../components/ui/popover';
import UiSegmented from '../../components/ui/UiSegmented.vue';

const props = defineProps<{
  product: Product;
  /** Null: a new one */
  field: ProductField | null;
  /** Clients who have already filled it in */
  filled: number;
  save: (field: { label: string; type: ProductFieldType }) => Promise<void>;
}>();
const emit = defineEmits<{ close: [] }>();

const TYPES = PRODUCT_FIELD_TYPES.map((value) => ({
  value,
  label: PRODUCT_FIELD_TYPE_LABELS[value],
}));
const label = ref(props.field?.label ?? '');
const type = ref<ProductFieldType>(props.field?.type ?? 'link');

const hint = computed(() => {
  if (!props.field)
    return tr(
      'It shows up in the details of every client you sell {product} to. You can then see here who’s still missing one.',
      { product: quoted(props.product.name) },
    );
  return props.filled
    ? tr(
        '{count} {count:client has it filled in, and the answer stays|clients have it filled in, and the answers stay}. To ask for something else, add a new field instead.',
        { count: props.filled },
      )
    : undefined;
});

async function submit(): Promise<void> {
  const name = label.value.trim();
  if (
    props.product.fields.some(
      (other) => other.id !== props.field?.id && fold(other.label) === fold(name),
    )
  )
    throw new Error(tr('This product already has a field with this name.'));
  await props.save({ label: name, type: type.value });
}
</script>

<template>
  <FormDialog
    :title="field ? tr('Edit {name}', { name: quoted(field.label) }) : tr('Add a field to fill in')"
    :hint="hint"
    :submit-label="field ? tr('Save') : tr('Add')"
    :disabled="!label.trim()"
    :submit="submit"
    @close="emit('close')"
  >
    <UiField :label="tr('Name')">
      <input
        v-model="label"
        maxlength="100"
        autocomplete="off"
        :placeholder="tr('Website link, delivery date…')"
      />
    </UiField>
    <UiField :label="tr('What goes in it')" :hint="tr('A date or a number counts as text.')" group>
      <UiSegmented v-model="type" :options="TYPES" :label="tr('What goes in it')" />
    </UiField>
  </FormDialog>
</template>

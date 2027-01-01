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
      'Il apparaît dans les infos de chaque client à qui tu vends {product}. Tu vois ensuite ici à qui il en manque un.',
      { product: quoted(props.product.name) },
    );
  return props.filled
    ? tr(
        '{count} {count:client l’a rempli, sa réponse reste|clients l’ont rempli, leurs réponses restent}. Pour demander autre chose, ajoute plutôt un nouveau champ.',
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
    throw new Error(tr('Ce produit a déjà un champ avec ce nom.'));
  await props.save({ label: name, type: type.value });
}
</script>

<template>
  <FormDialog
    :title="
      field
        ? tr('Modifier {name}', { name: quoted(field.label) })
        : tr('Ajouter un champ à remplir')
    "
    :hint="hint"
    :submit-label="field ? tr('Enregistrer') : tr('Ajouter')"
    :disabled="!label.trim()"
    :submit="submit"
    @close="emit('close')"
  >
    <UiField :label="tr('Son nom')">
      <input
        v-model="label"
        maxlength="100"
        autocomplete="off"
        :placeholder="tr('Lien du site, date de livraison…')"
      />
    </UiField>
    <UiField
      :label="tr('Ce qu’on y met')"
      :hint="tr('Une date ou un numéro, c’est du texte.')"
      group
    >
      <UiSegmented v-model="type" :options="TYPES" :label="tr('Ce qu’on y met')" />
    </UiField>
  </FormDialog>
</template>

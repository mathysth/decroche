<script setup lang="ts">
/** Un champ : son nom, ce qu'on y met, et ses réponses quand c'est un choix */
import { computed, reactive } from 'vue';

import { FormDialog, UiCheckbox, UiField, UiSelect } from '../../../../sdk/components';
import { quoted, tr } from '../../../../sdk/ui';

import {
  FIELD_TYPES,
  LIMITS,
  newId,
  TITLE,
  typesFor,
  type Choice,
  type CustomField,
  type FieldType,
} from '../../shared/definition';
import { sameName } from '../../shared/values';
import { TYPES } from '../modules';
import ChoiceList from './ChoiceList.vue';

const props = defineProps<{
  /** Null : un nouveau */
  field: CustomField | null;
  /** Le même, tel qu'il est enregistré */
  from: CustomField | null;
  taken: string[];
  /** Il a pu être rempli : seuls les types où ses valeurs rentrent sont proposés */
  filled?: boolean;
}>();
const emit = defineEmits<{ save: [field: CustomField]; close: [] }>();

const form = reactive({
  label: props.field?.label ?? '',
  type: props.field?.type ?? ('text' as FieldType),
  help: props.field?.help ?? '',
  required: !!props.field?.required,
  listed: props.field ? !!props.field.listed : true,
  choices: (props.field?.choices ?? []).map((choice) => ({ ...choice })) as Choice[],
});
const isTitle = props.field?.id === TITLE;
const types = computed(() => {
  const own = props.filled && props.from ? typesFor(props.from) : FIELD_TYPES;
  return FIELD_TYPES.filter((type) => own.includes(type)).map((value) => ({
    value,
    label: TYPES[value].label,
  }));
});
/** Un texte déjà rempli devient un choix : ses réponses arrivent toutes seules */
const converting = computed(
  () => props.filled && props.from?.type !== 'choice' && form.type === 'choice',
);
const offered = computed(() =>
  form.choices.filter(({ label, removed }) => !removed && label.trim()),
);
const twin = computed(() => props.taken.some((label) => sameName(label, form.label)));
const ready = computed(
  () =>
    !!form.label.trim() &&
    !twin.value &&
    (form.type !== 'choice' || converting.value || offered.value.length > 0),
);

async function save(): Promise<void> {
  const twice = offered.value.find(
    ({ label }, at) => offered.value.findIndex((one) => sameName(one.label, label)) !== at,
  );
  if (twice) throw new Error(tr('{name} y est deux fois.', { name: quoted(twice.label) }));
  emit('save', {
    id: props.field?.id ?? newId('f'),
    type: form.type,
    label: form.label.trim(),
    ...(form.help.trim() && { help: form.help.trim() }),
    ...((isTitle || (form.required && form.type !== 'boolean')) && { required: true as const }),
    ...((isTitle || form.listed) && { listed: true as const }),
    ...(form.type === 'choice' && {
      choices: form.choices
        .filter(({ label }) => label.trim())
        .map((choice) => ({ ...choice, label: choice.label.trim() })),
    }),
  });
}
</script>

<template>
  <FormDialog
    :title="field ? tr('Modifier le champ') : tr('Ajouter un champ')"
    :submit-label="field ? tr('Valider') : tr('Ajouter')"
    :submit="save"
    :disabled="!ready"
    @close="emit('close')"
  >
    <UiField
      :label="tr('Son nom')"
      :hint="twin ? tr('Un autre champ porte déjà ce nom.') : undefined"
    >
      <input
        v-model="form.label"
        :maxlength="LIMITS.name"
        autocomplete="off"
        :placeholder="tr('Date de livraison, état, montant…')"
      />
    </UiField>
    <UiField
      v-if="!isTitle"
      :label="tr('Ce qu’on y met')"
      :hint="
        converting
          ? tr('Chaque réponse déjà écrite devient un choix.')
          : filled && types.length > 1 && form.type !== from?.type
            ? tr('Si une valeur déjà écrite n’y rentre pas, rien ne change et je te le dis.')
            : undefined
      "
      group
    >
      <UiSelect
        v-model="form.type"
        :options="types"
        :searchable="false"
        :aria-label="tr('Ce qu’on y met')"
      />
    </UiField>
    <ChoiceList v-if="form.type === 'choice'" v-model="form.choices" :saved="from?.choices ?? []" />
    <UiField :label="tr('Une aide sous le champ (facultative)')">
      <input v-model="form.help" :maxlength="LIMITS.help" autocomplete="off" />
    </UiField>
    <template v-if="!isTitle">
      <UiCheckbox v-model="form.listed" :label="tr('Une colonne du tableau')" />
      <UiCheckbox
        v-if="form.type !== 'boolean'"
        v-model="form.required"
        :label="tr('Obligatoire')"
      />
    </template>
  </FormDialog>
</template>

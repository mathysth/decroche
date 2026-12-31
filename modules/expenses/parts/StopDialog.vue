<script setup>
/** Arrêter une dépense : elle quitte les mois à venir et reste dans ceux qui sont passés */
import { ref } from 'vue';
import { core, t, today } from 'decroche';

const props = defineProps({ expense: Object });
const emit = defineEmits(['saved', 'close']);

const day = ref(today());
async function save() {
  await core.data.update({
    collection: 'expenses',
    id: props.expense.id,
    data: { endsOn: day.value },
  });
  emit('saved');
}
</script>

<template>
  <Dialog
    :title="t('Arrêter {name} ?', { name: expense.name })"
    :hint="t('Elle reste comptée dans les mois passés. Après cette date, plus rien n’est compté.')"
    :submit-label="t('Arrêter')"
    :submit="save"
    :disabled="!day || day < expense.startsOn"
    @close="emit('close')"
  >
    <Field :label="t('Dernier jour')">
      <input v-model="day" type="date" :min="expense.startsOn" required />
    </Field>
  </Dialog>
</template>

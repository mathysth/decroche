<script setup>
/** Stop an expense: it leaves the coming months and stays in the past ones */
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
    :title="t('Stop {name}?', { name: expense.name })"
    :hint="t('It still counts in past months. Nothing is counted after this date.')"
    :submit-label="t('Stop')"
    :submit="save"
    :disabled="!day || day < expense.startsOn"
    @close="emit('close')"
  >
    <Field :label="t('Last day')">
      <input v-model="day" type="date" :min="expense.startsOn" required />
    </Field>
  </Dialog>
</template>

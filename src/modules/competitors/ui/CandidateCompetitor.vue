<script setup lang="ts">
/** Concurrents d'une fiche trouvée : ils suivent le client une fois gardé */
import { onMounted, ref } from 'vue';

import { api, errorMessage, toast } from '../../../sdk/ui';

import { loadCompetitors, type CompetitorChange } from './competitors';
import CompetitorPicker from './CompetitorPicker.vue';

const props = defineProps<{ id: number; leadId: number | null; disabled?: boolean }>();
const emit = defineEmits<{ filled: [] }>();

const own = `/modules/competitors/candidates/${props.id}`;
const ids = ref<number[]>([]);
const saving = ref(false);

onMounted(async () => {
  ids.value = await api.get<number[]>(own).catch(() => []);
  if (ids.value.length) emit('filled');
});
async function change(value: CompetitorChange): Promise<void> {
  saving.value = true;
  try {
    ids.value = await api.patch<number[]>(own, value);
    void loadCompetitors().catch(() => undefined);
  } catch (error) {
    toast(errorMessage(error), 'danger');
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <CompetitorPicker :ids="ids" :disabled="disabled || saving" @change="change" />
</template>

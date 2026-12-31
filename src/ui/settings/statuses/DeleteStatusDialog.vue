<script setup lang="ts">
/** Supprimer un statut créé ici : il faut dire où vont ses clients, et ce que deviennent les listes qui l'utilisent */
import { computed, ref } from 'vue';

import type { StatusDef } from '../../../shared/statuses';
import { tr } from '../../../shared/i18n';
import FormDialog from '../../components/FormDialog.vue';
import UiField from '../../components/UiField.vue';
import UiSelect from '../../components/ui/UiSelect.vue';
import { statusDot, statusLabel, statuses } from '../../statuses';

const props = defineProps<{
  status: StatusDef;
  count: number;
  remove: (replacement: string) => Promise<void>;
}>();
const emit = defineEmits<{ close: [] }>();

const others = computed(() => statuses.value.filter(({ key }) => key !== props.status.key));
const options = computed(() =>
  others.value.map(({ key }) => ({ value: key, label: statusLabel(key) })),
);
const replacement = ref((others.value.find(({ isDefault }) => isDefault) ?? others.value[0])!.key);
</script>

<template>
  <FormDialog
    :title="tr('Supprimer {name} ?', { name: statusLabel(status.key) })"
    :hint="
      status.isDefault
        ? tr(
            'Les nouveaux clients y arrivent aujourd’hui : ils iront aussi dans celui que tu choisis.',
          )
        : undefined
    "
    :submit-label="tr('Supprimer')"
    danger
    :submit="() => remove(replacement)"
    @close="emit('close')"
  >
    <UiField
      :label="
        count > 1
          ? tr('Ses {count} clients passent dans', { count })
          : count
            ? tr('Son client passe dans')
            : tr('Le statut qui le remplace')
      "
      :hint="
        tr(
          'Sa liste disparaît de Clients. Les autres listes qui l’utilisent prennent ce statut à la place.',
        )
      "
      group
    >
      <UiSelect
        v-model="replacement"
        :options="options"
        :aria-label="tr('Le statut qui le remplace')"
      >
        <template #value="{ option }">
          <span class="status-dot" :style="{ color: statusDot(replacement) }"></span>
          {{ option?.label }}
        </template>
      </UiSelect>
    </UiField>
  </FormDialog>
</template>

<style scoped>
.status-dot {
  margin-right: var(--s1);
}
</style>

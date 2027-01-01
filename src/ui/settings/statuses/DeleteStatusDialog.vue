<script setup lang="ts">
/** Delete a status created here: you must say where its clients go, and what happens to the lists that use it */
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
    :title="tr('Delete {name}?', { name: statusLabel(status.key) })"
    :hint="
      status.isDefault
        ? tr('New clients start here for now: they’ll go to the one you choose as well.')
        : undefined
    "
    :submit-label="tr('Delete')"
    danger
    :submit="() => remove(replacement)"
    @close="emit('close')"
  >
    <UiField
      :label="
        count > 1
          ? tr('Its {count} clients move to', { count })
          : count
            ? tr('Its client moves to')
            : tr('The status that replaces it')
      "
      :hint="
        tr(
          'Its list disappears from Clients. Other lists that use it switch to this status instead.',
        )
      "
      group
    >
      <UiSelect
        v-model="replacement"
        :options="options"
        :aria-label="tr('The status that replaces it')"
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

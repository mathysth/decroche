<script setup lang="ts">
/**
 * Replace the whole database. An earlier copy thinks it still has to send e-mails that have gone out since: we say so,
 * and the server pauses sending at the same time as it replaces the database, unless told otherwise.
 */
import { computed, ref } from 'vue';

import { tr } from '../../../shared/i18n';
import FormDialog from '../../components/FormDialog.vue';
import Icon from '../../components/Icon.vue';
import UiField from '../../components/UiField.vue';
import UiCheckbox from '../../components/ui/UiCheckbox.vue';

defineProps<{
  /** What will be there instead */
  hint: string;
  restore: (pause: boolean) => Promise<void>;
}>();
defineEmits<{ close: [] }>();

const WORD = tr('restore');
const typed = ref('');
const sure = computed(() => typed.value.trim().toLowerCase() === WORD);
const pause = ref(true);
</script>

<template>
  <FormDialog
    :title="tr('Replace the whole database?')"
    :hint="hint"
    :submit-label="tr('Replace the database')"
    :disabled="!sure"
    danger
    :submit="() => restore(pause)"
    @close="$emit('close')"
  >
    <p class="notice danger">
      <Icon name="alert" :size="16" />
      <span>
        <strong>{{ tr('Some emails may go out a second time.') }}</strong>
        {{ tr('In this copy, the ones sent since it was made are still waiting to go out.') }}
      </span>
    </p>
    <UiCheckbox
      v-model="pause"
      :label="tr('Pause automatic sending')"
      :hint="
        pause
          ? tr('Start it again once you’ve checked what’s planned.')
          : tr('Sending carries on the way it was when the copy was made.')
      "
    />
    <p class="muted small">
      {{ tr('What’s there now is backed up just before: you’ll be able to go back to it.') }}
    </p>
    <UiField :label="tr('Type “{word}” to confirm', { word: WORD })">
      <input v-model="typed" autocomplete="off" autocapitalize="off" spellcheck="false" />
    </UiField>
  </FormDialog>
</template>

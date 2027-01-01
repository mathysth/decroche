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

const WORD = tr('restaurer');
const typed = ref('');
const sure = computed(() => typed.value.trim().toLowerCase() === WORD);
const pause = ref(true);
</script>

<template>
  <FormDialog
    :title="tr('Remplacer toute la base ?')"
    :hint="hint"
    :submit-label="tr('Remplacer la base')"
    :disabled="!sure"
    danger
    :submit="() => restore(pause)"
    @close="$emit('close')"
  >
    <p class="notice danger">
      <Icon name="alert" :size="16" />
      <span>
        <strong>{{ tr('Des e-mails peuvent partir une deuxième fois.') }}</strong>
        {{ tr('Ceux envoyés depuis cette copie y sont encore à envoyer.') }}
      </span>
    </p>
    <UiCheckbox
      v-model="pause"
      :label="tr('Mettre les envois automatiques en pause')"
      :hint="
        pause
          ? tr('Tu les relanceras après avoir vérifié ce qui est prévu.')
          : tr('Ils reprennent comme au moment de la copie.')
      "
    />
    <p class="muted small">
      {{ tr('Ce qu’il y a maintenant est sauvegardé juste avant : tu pourras y revenir.') }}
    </p>
    <UiField :label="tr('Écris « {word} » pour confirmer', { word: WORD })">
      <input v-model="typed" autocomplete="off" autocapitalize="off" spellcheck="false" />
    </UiField>
  </FormDialog>
</template>

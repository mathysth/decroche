<script setup lang="ts">
/**
 * Quand les e-mails partent (administrateurs) : heures, relances, attente d'une réponse, mode essai. Ça se règle une
 * fois : replié, sauf en mode essai, où l'on vient surtout pour en sortir.
 */
import { ref } from 'vue';

import type { SendingSettings } from '../../../shared/outbox';
import type { SettingsResponse } from '../../../shared/types';
import { tr } from '../../../shared/i18n';
import { api } from '../../api';
import Fold from '../../components/Fold.vue';
import UiSwitch from '../../components/ui/UiSwitch.vue';
import { confirmAction, toast } from '../../feedback';
import InputCell from '../shared/InputCell.vue';
import { useLoad } from '../shared/load';
import { wholeNumber } from '../shared/numbers';
import FollowUpDialog from './FollowUpDialog.vue';

const props = defineProps<{
  settings: SendingSettings;
  /** Les heures en une phrase, lisibles sans ouvrir */
  hours: string;
  save: (fields: Partial<SendingSettings>) => Promise<void>;
}>();
const emit = defineEmits<{ dryRun: [on: boolean] }>();

const open = ref(props.settings.dryRun);
const { data: app, error, load } = useLoad(() => api.get<SettingsResponse>('/settings'));
const changingDelays = ref(false);

function saveTime(key: 'windowStart' | 'windowEnd') {
  return async (value: string) => {
    if (!value) throw new Error(tr('Il faut une heure.'));
    await props.save({ [key]: value });
  };
}

function onDelays(response: SettingsResponse): void {
  app.value = response;
  changingDelays.value = false;
  toast(tr('C’est noté'));
}

async function setDryRun(on: boolean): Promise<void> {
  if (
    !on &&
    !(await confirmAction({
      title: tr('Envoyer pour de vrai ?'),
      message: tr(
        'Ce que tu valides ensuite part vraiment chez tes clients. Ce que tu as validé en essai reste un essai.',
      ),
      confirmLabel: tr('Envoyer pour de vrai'),
    }))
  )
    return;
  emit('dryRun', on);
}
</script>

<template>
  <Fold v-model:open="open" :title="tr('Quand ça part')" :hint="hours">
    <div class="cells">
      <InputCell
        type="time"
        :label="tr('À partir de')"
        :hint="tr('Du lundi au vendredi, heure de Paris')"
        :value="settings.windowStart"
        :save="saveTime('windowStart')"
      />
      <InputCell
        type="time"
        :label="tr('Jusqu’à')"
        :value="settings.windowEnd"
        :save="saveTime('windowEnd')"
      />
      <div class="cell">
        <div class="label">
          {{ tr('Relances') }}
          <small v-if="error" class="error" role="alert">{{ error }}</small>
          <small v-else-if="app">{{
            tr('{first}, {second} et {last} jours après le premier e-mail', {
              first: app.values.followUpDays1,
              second: app.values.followUpDays2,
              last: app.values.lastMessageDays,
            })
          }}</small>
        </div>
        <button v-if="error" type="button" class="btn" @click="load">{{ tr('Réessayer') }}</button>
        <button v-else type="button" class="btn" :disabled="!app" @click="changingDelays = true">
          {{ tr('Changer') }}
        </button>
      </div>
      <InputCell
        :label="tr('Attendre sa réponse')"
        :hint="
          tr(
            'Après le dernier message. Ensuite, si tu ne l’as jamais eu au téléphone, il passe dans les appels.',
          )
        "
        :unit="tr('jours')"
        :value="String(settings.replyWaitDays)"
        :save="(text) => save({ replyWaitDays: wholeNumber(text, 1, 30) })"
      />
      <div class="cell">
        <div class="label">
          {{ tr('Mode essai') }}
          <small>{{ tr('Tout se passe comme pour de vrai, sauf que rien ne part.') }}</small>
        </div>
        <UiSwitch
          :model-value="settings.dryRun"
          :aria-label="tr('Mode essai')"
          @update:model-value="setDryRun"
        />
      </div>
    </div>

    <FollowUpDialog
      v-if="changingDelays && app"
      :values="app.values"
      :defaults="app.defaults"
      @saved="onDelays"
      @close="changingDelays = false"
    />
  </Fold>
</template>

<style scoped>
.label .error {
  color: var(--danger);
}
</style>

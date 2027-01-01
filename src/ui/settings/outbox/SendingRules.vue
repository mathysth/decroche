<script setup lang="ts">
/**
 * When e-mails go out (administrators): hours, follow-ups, waiting for a reply, test mode. It is set once: collapsed,
 * except in test mode, where people mostly come to leave it.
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
  /** The hours in one sentence, readable without opening */
  hours: string;
  save: (fields: Partial<SendingSettings>) => Promise<void>;
}>();
const emit = defineEmits<{ dryRun: [on: boolean] }>();

const open = ref(props.settings.dryRun);
const { data: app, error, load } = useLoad(() => api.get<SettingsResponse>('/settings'));
const changingDelays = ref(false);

function saveTime(key: 'windowStart' | 'windowEnd') {
  return async (value: string) => {
    if (!value) throw new Error(tr('Enter a time.'));
    await props.save({ [key]: value });
  };
}

function onDelays(response: SettingsResponse): void {
  app.value = response;
  changingDelays.value = false;
  toast(tr('Noted'));
}

async function setDryRun(on: boolean): Promise<void> {
  if (
    !on &&
    !(await confirmAction({
      title: tr('Send for real?'),
      message: tr(
        'What you approve from now on really goes out to your clients. What you approved as a test stays a test.',
      ),
      confirmLabel: tr('Send for real'),
    }))
  )
    return;
  emit('dryRun', on);
}
</script>

<template>
  <Fold v-model:open="open" :title="tr('When emails go out')" :hint="hours">
    <div class="cells">
      <InputCell
        type="time"
        :label="tr('From')"
        :hint="tr('Monday to Friday, Paris time')"
        :value="settings.windowStart"
        :save="saveTime('windowStart')"
      />
      <InputCell
        type="time"
        :label="tr('Until')"
        :value="settings.windowEnd"
        :save="saveTime('windowEnd')"
      />
      <div class="cell">
        <div class="label">
          {{ tr('Follow-ups') }}
          <small v-if="error" class="error" role="alert">{{ error }}</small>
          <small v-else-if="app">{{
            tr('{first}, {second} and {last} days after the first email', {
              first: app.values.followUpDays1,
              second: app.values.followUpDays2,
              last: app.values.lastMessageDays,
            })
          }}</small>
        </div>
        <button v-if="error" type="button" class="btn" @click="load">{{ tr('Try again') }}</button>
        <button v-else type="button" class="btn" :disabled="!app" @click="changingDelays = true">
          {{ tr('Change') }}
        </button>
      </div>
      <InputCell
        :label="tr('Wait for their reply')"
        :hint="
          tr(
            'After the last message. Then, if you’ve never spoken on the phone, they move into your calls.',
          )
        "
        :unit="tr('days')"
        :value="String(settings.replyWaitDays)"
        :save="(text) => save({ replyWaitDays: wholeNumber(text, 1, 30) })"
      />
      <div class="cell">
        <div class="label">
          {{ tr('Test mode') }}
          <small>{{
            tr('Everything happens as if it were real, except that nothing goes out.')
          }}</small>
        </div>
        <UiSwitch
          :model-value="settings.dryRun"
          :aria-label="tr('Test mode')"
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

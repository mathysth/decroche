<script setup lang="ts">
/** What applies to all mailboxes, set once so you do not look like a robot to Google */
import type { SendingSettings } from '../../../shared/outbox';
import { tr } from '../../../shared/i18n';
import Fold from '../../components/Fold.vue';
import InputCell from '../shared/InputCell.vue';
import { wholeNumber } from '../shared/numbers';

const props = defineProps<{
  settings: SendingSettings;
  save: (fields: Partial<SendingSettings>) => Promise<void>;
}>();

async function saveRampUp(text: string): Promise<void> {
  const days = text.split(/[,;\s]+/).filter(Boolean);
  if (days.length > 30) throw new Error(tr('30 days at most.'));
  await props.save({ rampUp: days.map((day) => wholeNumber(day, 0, 100)) });
}
</script>

<template>
  <Fold :title="tr('More settings')">
    <div class="cells">
      <InputCell
        :label="tr('Maximum emails per day')"
        :hint="tr('For the next mailboxes. The ones you’ve already added keep their own number.')"
        :value="String(settings.defaultDailyCap)"
        :save="(text) => save({ defaultDailyCap: wholeNumber(text, 1, 100) })"
      />
      <InputCell
        :label="tr('Gentle start')"
        :hint="
          tr(
            'The most emails per day, for each of a mailbox’s first days. Empty: it sends as many as the others straight away.',
          )
        "
        :value="settings.rampUp.join(', ')"
        inputmode="text"
        wide
        :save="saveRampUp"
      />
      <InputCell
        :label="tr('Time between two emails')"
        :hint="tr('At least, from the same mailbox')"
        :unit="tr('minutes')"
        :value="String(settings.minGapMinutes)"
        :save="(text) => save({ minGapMinutes: wholeNumber(text, 1, 120) })"
      />
    </div>
    <p class="muted">
      {{
        tr(
          'Emails go out at random times during the day. A client keeps the same mailbox from the first email to the last follow-up.',
        )
      }}
    </p>
  </Fold>
</template>

<style scoped>
.muted {
  margin-top: var(--s3);
}
</style>

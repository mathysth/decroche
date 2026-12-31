<script setup lang="ts">
/** Ce qui vaut pour toutes les boîtes, réglé une fois pour ne pas passer pour un robot aux yeux de Google */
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
  if (days.length > 30) throw new Error(tr('30 jours au plus.'));
  await props.save({ rampUp: days.map((day) => wholeNumber(day, 0, 100)) });
}
</script>

<template>
  <Fold :title="tr('Plus de réglages')">
    <div class="cells">
      <InputCell
        :label="tr('E-mails par jour au plus')"
        :hint="tr('Pour les prochaines boîtes. Celles déjà ajoutées gardent leur nombre.')"
        :value="String(settings.defaultDailyCap)"
        :save="(text) => save({ defaultDailyCap: wholeNumber(text, 1, 100) })"
      />
      <InputCell
        :label="tr('Démarrage en douceur')"
        :hint="
          tr(
            'Le plus d’e-mails par jour, pour chacun des premiers jours d’une boîte. Vide : elle envoie tout de suite autant que les autres.',
          )
        "
        :value="settings.rampUp.join(', ')"
        inputmode="text"
        wide
        :save="saveRampUp"
      />
      <InputCell
        :label="tr('Temps entre deux e-mails')"
        :hint="tr('Au moins, depuis la même boîte')"
        :unit="tr('minutes')"
        :value="String(settings.minGapMinutes)"
        :save="(text) => save({ minGapMinutes: wholeNumber(text, 1, 120) })"
      />
    </div>
    <p class="muted">
      {{
        tr(
          'Les départs tombent au hasard dans la journée. Un client garde la même boîte du premier e-mail à la dernière relance.',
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

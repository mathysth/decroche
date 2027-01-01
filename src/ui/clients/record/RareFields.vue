<script lang="ts">
/** ISO country codes. They are used to read their numbers and write to them in their language. */
const COUNTRIES =
  'AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CD CF CG CH CI CK CL CM CN CO CR CU CV CW CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(
    ' ',
  );
</script>

<script setup lang="ts">
/** What is rarely corrected: the company, the country, the links */
import { COUNTRY_CODES, formatter, isCountryCode } from '../../../shared/base';
import { computed } from 'vue';

import { currentLocale, tr } from '../../../shared/i18n';
import Fold from '../../components/Fold.vue';
import UiField from '../../components/UiField.vue';
import UiSelect from '../../components/ui/UiSelect.vue';
import type { RecordDraft } from './draft';

const draft = defineModel<RecordDraft>({ required: true });
const fmt = formatter(currentLocale());

/** Most frequent first, the others in alphabetical order; an unknown code already noted stays selected */
const countries = computed(() => {
  const others = [...new Set([...COUNTRIES, draft.value.country])]
    .filter((code) => code && !isCountryCode(code))
    .map((value) => ({ value, label: fmt.regionName(value) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return [
    { value: '', label: tr('I don’t know') },
    ...COUNTRY_CODES.map((value) => ({ value: value as string, label: fmt.regionName(value) })),
    ...others,
  ];
});
</script>

<template>
  <Fold :title="tr('Their business and links')">
    <div class="fields">
      <UiField :label="tr('SIRET or SIREN')" data-field="siret">
        <input v-model="draft.siret" maxlength="20" autocomplete="off" />
      </UiField>
      <UiField :label="tr('Legal name')" data-field="legalName">
        <input v-model="draft.legalName" maxlength="120" autocomplete="off" />
      </UiField>
      <UiField
        :label="tr('Their country')"
        :hint="
          tr(
            'Used to read their phone numbers, pick their currency and write to them in their language.',
          )
        "
        data-field="country"
        group
      >
        <UiSelect v-model="draft.country" :options="countries" :aria-label="tr('Their country')" />
      </UiField>
      <UiField :label="tr('Their website')" data-field="website">
        <input v-model="draft.website" maxlength="290" inputmode="url" autocomplete="off" />
      </UiField>
      <UiField :label="tr('Their Instagram')" data-field="instagram">
        <input v-model="draft.instagram" maxlength="300" autocomplete="off" />
      </UiField>
    </div>
  </Fold>
</template>

<style scoped>
.fields {
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  padding-top: var(--s2);
}
</style>

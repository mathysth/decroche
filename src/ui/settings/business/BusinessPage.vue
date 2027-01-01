<script setup lang="ts">
/** My business: what you sell and to whom. The AI searches, writes and prepares calls with it. */
import { computed, reactive, watch } from 'vue';

import {
  BUSINESS_FIELDS,
  BUSINESS_MAX,
  EMPTY_BUSINESS,
  type BusinessField,
  type BusinessProfileResponse,
} from '../../../shared/business-profile';
import { currentLocale, tr, trServer } from '../../../shared/i18n';
import { api } from '../../api';
import UiField from '../../components/UiField.vue';
import { toast } from '../../feedback';
import SectionPage from '../../layout/SectionPage.vue';
import { useAction } from '../shared/action';
import { useLoad } from '../shared/load';
import LoadState from '../shared/LoadState.vue';

const { data, error, load } = useLoad(() =>
  api.get<BusinessProfileResponse>('/ai-instructions/business'),
);
const { busy, run } = useAction();
const form = reactive({ ...EMPTY_BUSINESS });
watch(data, (value) => value && Object.assign(form, value.profile));

const FIELDS: Record<BusinessField, { label: string; hint?: string; rows?: number }> = {
  company: { label: tr('Le nom de ton entreprise') },
  offer: {
    label: tr('Ce que tu vends'),
    hint: tr('Écris les prix et les faits que l’IA a le droit d’avancer. Elle n’en inventera pas.'),
    rows: 7,
  },
  goodFit: { label: tr('Tes bons clients'), rows: 4 },
  badFit: { label: tr('Ceux à écarter'), rows: 4 },
  signature: { label: tr('Ta signature dans les e-mails') },
};
const dirty = computed(
  () => !!data.value && BUSINESS_FIELDS.some((field) => form[field] !== data.value!.profile[field]),
);
const writers = computed(() =>
  new Intl.ListFormat(currentLocale()).format(
    data.value?.writtenBy.map(({ name }) => trServer(name)) ?? [],
  ),
);

async function save(): Promise<void> {
  const next = await run('save', () =>
    api.put<BusinessProfileResponse>('/ai-instructions/business', form),
  );
  if (!next) return;
  data.value = next;
  toast(tr('C’est noté pour la prochaine fois'));
}
</script>

<template>
  <SectionPage
    :title="tr('Mon activité')"
    :text="
      tr('Ce que tu vends et à qui. L’IA s’en sert pour chercher, écrire et préparer tes appels.')
    "
  >
    <LoadState :ready="!!data" :error="error" @retry="load">
      <p v-if="writers" class="notice">
        <span
          >{{
            tr('Pour l’instant, ces textes viennent de tes modules : {names}.', { names: writers })
          }}
          <RouterLink to="/settings/modules" class="link">{{ tr('Voir les modules') }}</RouterLink>
        </span>
      </p>
      <form class="stack" @submit.prevent="save">
        <UiField
          v-for="field in BUSINESS_FIELDS"
          :key="field"
          :label="FIELDS[field].label"
          :hint="FIELDS[field].hint"
        >
          <textarea
            v-if="FIELDS[field].rows"
            v-model="form[field]"
            :rows="FIELDS[field].rows"
            :maxlength="BUSINESS_MAX[field]"
          ></textarea>
          <input v-else v-model="form[field]" :maxlength="BUSINESS_MAX[field]" autocomplete="off" />
        </UiField>
        <div class="row">
          <button type="submit" class="btn primary" :disabled="!dirty || !!busy">
            {{ tr('Enregistrer') }}
          </button>
        </div>
      </form>
    </LoadState>
  </SectionPage>
</template>

<style scoped>
.notice {
  margin-bottom: var(--s6);
}
</style>

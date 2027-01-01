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
  company: { label: tr('Your company name') },
  offer: {
    label: tr('What you sell'),
    hint: tr('Write down the prices and facts the AI is allowed to use. It won’t make any up.'),
    rows: 7,
  },
  goodFit: { label: tr('Your good clients'), rows: 4 },
  badFit: { label: tr('The ones to skip'), rows: 4 },
  signature: { label: tr('Your email signature') },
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
  toast(tr('Noted for next time'));
}
</script>

<template>
  <SectionPage
    :title="tr('My business')"
    :text="tr('What you sell and to whom. The AI uses it to search, write and prepare your calls.')"
  >
    <LoadState :ready="!!data" :error="error" @retry="load">
      <p v-if="writers" class="notice">
        <span
          >{{ tr('For now, these texts come from your modules: {names}.', { names: writers }) }}
          <RouterLink to="/settings/modules" class="link">{{ tr('See the modules') }}</RouterLink>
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
            {{ tr('Save') }}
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

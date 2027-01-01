<script setup lang="ts">
/** Who they are, who to call and where: what you check first on the phone */
import { computed } from 'vue';

import { tr } from '../../../shared/i18n';
import { kindLabel, leadKinds } from '../../../shared/trade';
import ContactListEditor from '../../components/ContactListEditor.vue';
import UiField from '../../components/UiField.vue';
import UiSegmented from '../../components/ui/UiSegmented.vue';
import type { RecordDraft } from './draft';

const draft = defineModel<RecordDraft>({ required: true });

const kinds = computed(() => leadKinds().map(({ id }) => ({ value: id, label: kindLabel(id) })));
const activity = computed({
  get: () => draft.value.activity ?? '',
  set: (value) => (draft.value.activity = value || null),
});
</script>

<template>
  <section>
    <div class="head">
      <h2 class="section-title">{{ tr('Who they are') }}</h2>
      <UiSegmented
        v-if="kinds.length > 1"
        v-model="activity"
        data-field="activity"
        :options="kinds"
        :label="tr('Type')"
      />
    </div>
    <div class="fields">
      <UiField :label="tr('Name')" data-field="name">
        <input v-model="draft.name" maxlength="80" autocomplete="off" />
      </UiField>
      <UiField :label="tr('Your contact')" data-field="contactName">
        <input
          v-model="draft.contactName"
          maxlength="120"
          autocomplete="off"
          :placeholder="tr('Their first and last name')"
        />
      </UiField>
      <ContactListEditor
        v-model="draft.phones"
        kind="phone"
        data-field="phones"
        :label="tr('Their phone numbers')"
        :country="draft.country"
      />
      <ContactListEditor
        v-model="draft.emails"
        kind="email"
        data-field="emails"
        :label="tr('Their emails')"
      />
      <UiField :label="tr('Their address')" data-field="address">
        <input v-model="draft.address" maxlength="300" autocomplete="off" />
      </UiField>
      <UiField :label="tr('Their city')" data-field="city">
        <input v-model="draft.city" maxlength="120" autocomplete="off" />
      </UiField>
    </div>
  </section>
</template>

<style scoped>
.head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--s2) var(--s4);
  margin-bottom: var(--s4);
}

.section-title {
  margin: 0;
}

.fields {
  /* Wide enough to read an e-mail address in full */
  grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr));
  gap: var(--s5) var(--s4);
}
</style>

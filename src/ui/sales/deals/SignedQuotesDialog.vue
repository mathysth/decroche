<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';

import { tr } from '../../../shared/i18n';
import type { SaleQuote } from '../../../shared/sales';
import { api, errorMessage } from '../../api';
import { formatDate } from '../../format';
import FormDialog from '../../components/FormDialog.vue';

const emit = defineEmits<{ close: [] }>();
const list = ref<(SaleQuote & { clientName: string; leadId: number | null })[]>([]);
const filter = ref('');
const busy = ref(true);
const error = ref('');
const rows = computed(() => {
  const text = filter.value.trim().toLocaleLowerCase();
  return list.value.filter(({ number, clientName }) =>
    `${number} ${clientName}`.toLocaleLowerCase().includes(text),
  );
});
async function load(): Promise<void> {
  busy.value = true;
  error.value = '';
  try {
    list.value = await api.get('/sales/signed-quotes');
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
onMounted(load);
</script>

<template>
  <FormDialog
    :title="tr('Signed quotes')"
    :submit-label="tr('Close')"
    :submit="async () => emit('close')"
    wide
    @close="emit('close')"
  >
    <input
      v-model="filter"
      type="search"
      :aria-label="tr('Search by client or quote number')"
      :placeholder="tr('Search by client or quote number')"
    />
    <p v-if="busy" class="muted" role="status">{{ tr('Loading…') }}</p>
    <p v-else-if="error" class="notice danger" role="alert">
      {{ error }} <button class="link" type="button" @click="load">{{ tr('Try again') }}</button>
    </p>
    <p v-else-if="!rows.length" class="muted">{{ tr('No signed quotes found.') }}</p>
    <ul v-else class="list-plain signed-list">
      <li v-for="quote in rows" :key="quote.id">
        <div>
          <strong>{{ quote.clientName }}</strong>
          <p class="muted small">{{ quote.number }} · {{ formatDate(quote.issuedOn) }}</p>
        </div>
        <a class="btn sm" :href="`/api/sales/quotes/${quote.id}/signed`" download>{{
          tr('Signed PDF')
        }}</a>
      </li>
    </ul>
  </FormDialog>
</template>

<style scoped>
.signed-list li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--s2);
  padding: 8px 0;
  border-top: 1px solid var(--line);
}
</style>

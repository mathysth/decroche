<script setup lang="ts">
import QuoteSheetFrame from './QuoteSheetFrame.vue';
import QuoteSheetMode from './QuoteSheetMode.vue';
import { computed, ref } from 'vue';

import { tr } from '../../../shared/i18n';
import DocumentTextEditor from './DocumentTextEditor.vue';
import { quoteBody, quoteDays, type QuoteDraft } from './quote-draft';
import QuoteFields from './QuoteFields.vue';
import QuotePreview from './QuotePreview.vue';
import { readSaleLines, type DiscountDraft, type LineDraft } from './sale-lines';
import SaleLinesEditor from './SaleLinesEditor.vue';

const props = defineProps<{ issuer: string; depositPercent: number | null }>();
const quote = defineModel<QuoteDraft>('quote', { required: true });
const drafts = defineModel<LineDraft[]>('lines', { required: true });
const totalDiscount = defineModel<DiscountDraft | null>('discount', { required: true });
const preview = ref(false);
const draft = computed(() => {
  const lines = readSaleLines(drafts.value, totalDiscount.value);
  if (
    !lines ||
    !quote.value.name.trim() ||
    !quoteDays(quote.value.validDays) ||
    props.depositPercent === null
  )
    return null;
  return { ...quoteBody(quote.value), lines, depositPercent: props.depositPercent };
});
</script>

<template>
  <div class="qs-desk live-quote" @invalid.capture="preview = false">
    <div class="qs-bar">
      <p class="qs-hint">
        {{
          preview
            ? tr('This is what your client will see.')
            : tr('Click any text or price to change it.')
        }}
      </p>
      <QuoteSheetMode
        v-model="preview"
        class="segmented"
        :label="tr('Quote display')"
        :edit-label="tr('Edit')"
        :preview-label="tr('View as the client')"
      />
    </div>

    <QuotePreview v-if="preview" :draft="draft" />
    <QuoteSheetFrame v-show="!preview" :issuer="issuer" :title="tr('Quotes')">
      <QuoteFields v-model="quote" />
      <section>
        <h2>{{ tr('Price details') }}</h2>
        <SaleLinesEditor v-model="drafts" v-model:discount="totalDiscount" sheet />
      </section>
      <section>
        <h2>{{ tr('What’s included') }}</h2>
        <DocumentTextEditor
          v-model="quote.details"
          field="quoteDetails"
          :label="tr('Details printed on the quote (optional)')"
          :context="
            drafts
              .map(({ label }) => label)
              .filter(Boolean)
              .join(', ')
              .slice(0, 2000)
          "
          :placeholder="tr('For example: 5 pages, 2 rounds of changes, delivery within 3 weeks')"
        />
      </section>
    </QuoteSheetFrame>
  </div>
</template>

<style scoped>
.live-quote {
  --ink: var(--text);
  --mute: var(--muted);
  --accent-soft: var(--sunken);
  --baltic: var(--line-control);
}
</style>

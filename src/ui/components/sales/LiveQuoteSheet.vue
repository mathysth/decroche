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
            ? tr('Voici ce que ton client verra.')
            : tr('Clique sur un texte ou un prix pour le modifier.')
        }}
      </p>
      <QuoteSheetMode
        v-model="preview"
        class="segmented"
        :label="tr('Affichage du devis')"
        :edit-label="tr('Modifier')"
        :preview-label="tr('Voir comme le client')"
      />
    </div>

    <QuotePreview v-if="preview" :draft="draft" />
    <QuoteSheetFrame v-show="!preview" :issuer="issuer" :title="tr('Devis')">
      <QuoteFields v-model="quote" />
      <section>
        <h2>{{ tr('Détail du prix') }}</h2>
        <SaleLinesEditor v-model="drafts" v-model:discount="totalDiscount" sheet />
      </section>
      <section>
        <h2>{{ tr('Ce qui est prévu') }}</h2>
        <DocumentTextEditor
          v-model="quote.details"
          field="quoteDetails"
          :label="tr('Précisions imprimées sur le devis (facultatif)')"
          :context="
            drafts
              .map(({ label }) => label)
              .filter(Boolean)
              .join(', ')
              .slice(0, 2000)
          "
          :placeholder="tr('Par exemple : 5 pages, 2 allers-retours, livraison sous 3 semaines')"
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

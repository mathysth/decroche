<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue';

import { tr } from '../../../shared/i18n';
import { BILLING_LABELS, BILLINGS, lineFromProduct, parseEuros } from '../../../shared/sales';
import { activeProducts, productPriceText, products } from '../../products';
import { totalsText } from '../../sales';
import Icon from '../Icon.vue';
import UiField from '../UiField.vue';
import UiSelect from '../ui/UiSelect.vue';
import RichTextEditor from '../ui/RichTextEditor.vue';
import DocumentTextEditor from './DocumentTextEditor.vue';
import SaleDiscountFields from './SaleDiscountFields.vue';
import {
  draftTotals,
  lineDraft,
  readSaleLines,
  type DiscountDraft,
  type LineDraft,
} from './sale-lines';

defineProps<{ sheet?: boolean }>();
const lines = defineModel<LineDraft[]>({ required: true });
const totalDiscount = defineModel<DiscountDraft | null>('discount', { required: true });
const totals = computed(() => draftTotals(lines.value, totalDiscount.value));
const hasOnce = computed(() => lines.value.some((line) => line.billing === 'once'));
const newDiscount = (): DiscountDraft => ({
  type: 'percent',
  value: '',
  label: '',
  description: '',
});
const priceProblem = computed(
  () =>
    (totalDiscount.value || lines.value.some(({ discount }) => discount)) &&
    lines.value.length > 0 &&
    lines.value.every(({ label, amount }) => label.trim() && parseEuros(amount) !== null) &&
    !readSaleLines(lines.value, totalDiscount.value),
);
const choices = ref<HTMLElement | null>(null);
const list = ref<HTMLElement | null>(null);
onMounted(() => {
  if (!lines.value.length) choices.value?.querySelector('button')?.focus();
});

const billingOptions = BILLINGS.map((value) => ({ value, label: BILLING_LABELS[value] }));

function rangeText(line: LineDraft): string | null {
  const product = products.value.find((product) => product.id === line.productId);
  return product && product.priceMaxCents !== null ? productPriceText(product) : null;
}

async function addFreeLine(): Promise<void> {
  lines.value.push(
    lineDraft({
      productId: null,
      label: '',
      description: null,
      amountCents: null,
      billing: 'once',
    }),
  );
  await nextTick();
  list.value?.querySelector<HTMLInputElement>('li:last-child .what')?.focus();
}
</script>

<template>
  <component
    :is="sheet ? 'div' : UiField"
    v-bind="sheet ? {} : { label: tr('What you’re selling them'), group: true }"
    :class="{ 'sheet-lines': sheet }"
  >
    <ul v-if="lines.length" ref="list" class="list-plain">
      <li v-for="(line, index) in lines" :key="line.key" :class="{ 'qs-line': sheet }">
        <input
          v-model="line.label"
          class="what"
          maxlength="500"
          autocomplete="off"
          :aria-label="
            line.billing === 'once' ? tr('What you’re selling them') : tr('Subscription name')
          "
          :placeholder="
            line.billing === 'once'
              ? tr('For example: photo shoot')
              : tr('For example, website maintenance')
          "
        />
        <span :class="{ 'qs-money': sheet }">
          <input
            v-model="line.amount"
            inputmode="decimal"
            autocomplete="off"
            :aria-label="tr('Amount (€)')"
            :placeholder="tr('Amount (€)')"
            :aria-invalid="line.amount !== '' && parseEuros(line.amount) === null"
          />
          <span v-if="sheet" aria-hidden="true">€</span>
        </span>
        <UiSelect v-model="line.billing" :options="billingOptions" :aria-label="tr('Payment')" />
        <button
          type="button"
          :class="sheet ? 'qs-icon' : 'btn ghost icon'"
          :aria-label="tr('Remove {label}', { label: line.label || tr('the line') })"
          :title="tr('Remove')"
          @click="lines.splice(index, 1)"
        >
          <Icon name="x" :size="17" />
        </button>
        <p v-if="rangeText(line)" class="muted small full">
          {{ tr('Catalogue price: {rangeText}', { rangeText: rangeText(line) }) }}
        </p>
        <DocumentTextEditor
          v-if="sheet && (line.described || line.billing !== 'once')"
          v-model="line.description"
          field="lineDescription"
          :label="tr('Description (printed on the quote)')"
          :placeholder="tr('Description (printed on the quote)')"
          :context="line.label"
          class="full"
        />
        <RichTextEditor
          v-else-if="line.described || line.billing !== 'once'"
          v-model="line.description"
          class="full"
          :rows="2"
          :maxlength="2000"
          :label="tr('Description (printed on the quote)')"
          :placeholder="tr('Description (printed on the quote)')"
        />
        <button v-else type="button" class="link muted small full" @click="line.described = true">
          {{ tr('Add a description') }}
        </button>
        <SaleDiscountFields
          v-if="line.discount"
          v-model="line.discount"
          class="full"
          :label="tr('Line discount')"
          @remove="line.discount = null"
        />
        <button
          v-else
          type="button"
          class="link muted small full"
          @click="line.discount = newDiscount()"
        >
          {{ tr('Add discount to this line') }}
        </button>
      </li>
    </ul>
    <div ref="choices" class="chips">
      <button
        v-for="product in activeProducts"
        :key="product.id"
        type="button"
        class="chip sm"
        @click="lines.push(lineDraft(lineFromProduct(product)))"
      >
        <Icon name="plus" :size="14" />{{ product.name
        }}<span class="count">{{ productPriceText(product) }}</span>
      </button>
      <button type="button" class="chip sm" :disabled="lines.length >= 20" @click="addFreeLine">
        <Icon name="plus" :size="14" />{{ tr('Something else') }}
      </button>
    </div>
    <SaleDiscountFields
      v-if="totalDiscount"
      v-model="totalDiscount"
      :label="tr('Discount on the one-off total')"
      @remove="totalDiscount = null"
    />
    <button
      v-else-if="hasOnce"
      type="button"
      class="chip sm"
      @click="totalDiscount = newDiscount()"
    >
      {{ tr('Discount on the one-off total') }}
    </button>
    <p v-if="priceProblem" class="danger-text small" role="alert">
      {{ tr('Check the discounts. A discount cannot exceed the amount it applies to.') }}
    </p>
    <p v-if="lines.length" :class="sheet ? 'qs-total' : 'total'">
      <span>{{ tr('Total') }}</span> <strong class="num">{{ totalsText(totals) }}</strong>
    </p>
  </component>
</template>

<style scoped>
.sheet-lines .qs-line {
  grid-template-columns: minmax(0, 1fr) minmax(78px, 132px) minmax(84px, 124px) 28px;
  margin-bottom: 0;
}

.sheet-lines .qs-total {
  margin-top: var(--s4);
}

@container (max-width: 520px) {
  .sheet-lines .qs-line {
    grid-template-columns: minmax(0, 1fr) minmax(84px, 124px) 28px;
  }
}

li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 128px 140px auto;
  gap: 6px var(--s2);
  align-items: center;
  margin-bottom: var(--s4);
}

.full {
  grid-column: 1 / -1;
}

.link.full {
  justify-self: start;
  min-height: 28px;
}

.total {
  margin-top: var(--s2);
  color: var(--muted);
}

.total strong {
  margin-left: 6px;
  color: var(--text);
  font-size: var(--fs-18);
}

@media (max-width: 860px) {
  li {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
  }

  .what {
    grid-column: 1 / -1;
  }

  .link.full {
    min-height: 44px;
  }
}
</style>

<script setup lang="ts">
/**
 * What you sell, and for each product the fields to fill in client by client: they are then used to search for its
 * clients. Archiving a product removes it from the choices without touching the clients or sales that have it.
 */
import { computed, nextTick, ref } from 'vue';

import type { Product, ProductField } from '../../../shared/sales';
import { quoted, tr } from '../../../shared/i18n';
import { productFieldKey } from '../../../shared/views';
import { api } from '../../api';
import EmptyState from '../../components/EmptyState.vue';
import Fold from '../../components/Fold.vue';
import Icon from '../../components/Icon.vue';
import ProductDialog from '../../components/sales/ProductDialog.vue';
import { fold } from '../../components/ui/popover';
import { confirmAction, toast } from '../../feedback';
import SectionPage from '../../layout/SectionPage.vue';
import { leadsError, loadLeads } from '../../leads';
import { activeProducts, loadProducts, products } from '../../products';
import { revealInScrollArea } from '../../scroll';
import { useAction } from '../shared/action';
import { countClients } from '../shared/clients';
import { useLoad } from '../shared/load';
import LoadState from '../shared/LoadState.vue';
import FieldDialog from './FieldDialog.vue';
import ProductBlock from './ProductBlock.vue';

/** Each field's numbers are counted from the client list: without it, they would be wrong */
async function readClients(): Promise<true> {
  await loadLeads();
  if (leadsError.value) throw new Error(leadsError.value);
  return true;
}
const {
  data: ready,
  error,
  load,
} = useLoad(() => Promise.all([loadProducts(), readClients()]).then(() => true));
const { run } = useAction();

const archived = computed(() => products.value.filter((product) => product.archived));
const text = ref('');
const found = computed(() => {
  const query = fold(text.value.trim());
  return activeProducts.value.filter(({ name, description, fields }) =>
    fold([name, description, ...fields.map(({ label }) => label)].join(' ')).includes(query),
  );
});

/* ---- Products ---- */
const editing = ref<Product | 'new' | null>(null);
async function saved(id: number): Promise<void> {
  const added = editing.value === 'new';
  editing.value = null;
  toast(added ? tr('Added') : tr('Saved'));
  if (!added) return;
  // The list is sorted by name: we show where it landed
  text.value = '';
  await nextTick();
  revealInScrollArea(document.getElementById(`product-${id}`), 'center');
}

async function setArchived({ id }: Product, value: boolean): Promise<boolean> {
  const result = await run('archive', () =>
    api.put<{ products: Product[] }>(`/products/${id}/archived`, { archived: value }),
  );
  if (result) products.value = result.products;
  return !!result;
}
async function archive(product: Product, value: boolean): Promise<void> {
  if (await setArchived(product, value))
    toast(value ? tr('Now archived') : tr('Back on sale'), 'ok', undefined, {
      label: tr('Cancel'),
      run: () => void setArchived(product, !value),
    });
}

/* ---- Fields ---- */
/** Without an id: a new one */
type FieldInput = Omit<ProductField, 'id'> & { id?: string };
const editingField = ref<{ product: Product; field: ProductField | null } | null>(null);

const filledCount = (product: Product, field: ProductField | null) =>
  field
    ? countClients({
        productFields: [
          productFieldKey({ productId: product.id, fieldId: field.id, filled: true }),
        ],
      })
    : 0;

/** The server replaces the whole product: we start from its latest version */
async function saveFields(
  id: number,
  change: (fields: ProductField[]) => FieldInput[],
): Promise<true> {
  const product = products.value.find((item) => item.id === id)!;
  const result = await api.put<{ products: Product[] }>(`/products/${id}`, {
    ...product,
    fields: change(product.fields),
  });
  products.value = result.products;
  return true;
}

async function saveField(input: Omit<ProductField, 'id'>): Promise<void> {
  const { product, field } = editingField.value!;
  await saveFields(product.id, (fields) =>
    field
      ? fields.map((other) => (other.id === field.id ? { ...input, id: field.id } : other))
      : [...fields, input],
  );
  editingField.value = null;
  toast(field ? tr('Saved') : tr('Field added'));
}

async function removeField(product: Product, field: ProductField): Promise<void> {
  // Someone may have filled it in since the page was opened: we recount before deleting
  if (!(await run('fields', readClients))) return;
  const count = filledCount(product, field);
  const ok =
    !count ||
    (await confirmAction({
      title: tr('Remove {name}?', { name: quoted(field.label) }),
      message: tr(
        '{count} {count:client has it filled in: the answer is|clients have it filled in: the answers are} lost, even if you create a field with the same name again.',
        { count },
      ),
      confirmLabel: tr('Remove'),
      danger: true,
    }));
  const without = (fields: ProductField[]) => fields.filter(({ id }) => id !== field.id);
  if (!ok || !(await run('fields', () => saveFields(product.id, without)))) return;
  const { label, type } = field;
  const place = product.fields.findIndex(({ id }) => id === field.id);
  const back = (fields: ProductField[]) => [
    ...fields.slice(0, place),
    { label, type },
    ...fields.slice(place),
  ];
  toast(
    tr('Field removed'),
    'ok',
    undefined,
    // With no response to lose, putting it back costs nothing
    count
      ? undefined
      : { label: tr('Cancel'), run: () => void run('fields', () => saveFields(product.id, back)) },
  );
}

const gestures = (product: Product) => ({
  edit: () => (editing.value = product),
  archive: (value: boolean) => void archive(product, value),
  addField: () => (editingField.value = { product, field: null }),
  editField: (field: ProductField) => (editingField.value = { product, field }),
  removeField: (field: ProductField) => void removeField(product, field),
});
</script>

<template>
  <SectionPage
    :title="tr('What you sell')"
    :text="
      tr(
        'Choose them in a client’s details: their sale and quote fill themselves in. Give them fields, like “Website link”, to find the clients who are missing one.',
      )
    "
  >
    <template v-if="products.length" #actions>
      <button type="button" class="btn primary" @click="editing = 'new'">
        <Icon name="plus" :size="18" />{{ tr('Add a product') }}
      </button>
    </template>

    <LoadState :ready="!!ready" :error="error" @retry="load">
      <EmptyState
        v-if="!products.length"
        :title="tr('Nothing to sell yet')"
        :text="tr('Start with what you sell most: a name and a price.')"
      >
        <button type="button" class="btn primary" @click="editing = 'new'">
          {{ tr('Add a product') }}
        </button>
      </EmptyState>

      <input
        v-if="activeProducts.length > 8 || text"
        v-model="text"
        type="search"
        class="search"
        :placeholder="tr('Find a product')"
        :aria-label="tr('Find a product')"
      />
      <div class="blocks">
        <ProductBlock
          v-for="product in found"
          :key="product.id"
          :product="product"
          v-on="gestures(product)"
        />
      </div>
      <p v-if="products.length && !found.length" class="muted">
        {{ text ? tr('No products match these words.') : tr('Nothing on sale right now.') }}
      </p>

      <Fold
        v-if="archived.length"
        :title="tr('Archived')"
        :count="archived.length"
        :hint="tr('No longer offered, but still on the clients and sales that have them')"
      >
        <div class="blocks">
          <ProductBlock
            v-for="product in archived"
            :key="product.id"
            :product="product"
            v-on="gestures(product)"
          />
        </div>
      </Fold>
    </LoadState>

    <ProductDialog
      v-if="editing"
      :product="editing === 'new' ? null : editing"
      @saved="saved"
      @close="editing = null"
    />
    <FieldDialog
      v-if="editingField"
      :product="editingField.product"
      :field="editingField.field"
      :filled="filledCount(editingField.product, editingField.field)"
      :save="saveField"
      @close="editingField = null"
    />
  </SectionPage>
</template>

<style scoped>
.search {
  margin-bottom: var(--s4);
}

.blocks {
  display: grid;
  gap: var(--s4);
}
</style>

<script setup lang="ts">
/**
 * Ce que tu vends, et pour chaque produit les champs à remplir client par client : ils servent ensuite à chercher ses
 * clients. Archiver un produit le retire des choix sans toucher aux clients ni aux ventes qui l'ont.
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

/** Les nombres de chaque champ se comptent sur la liste des clients : sans elle, ils seraient faux */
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

/* ---- Produits ---- */
const editing = ref<Product | 'new' | null>(null);
async function saved(id: number): Promise<void> {
  const added = editing.value === 'new';
  editing.value = null;
  toast(added ? tr('Ajouté') : tr('Enregistré'));
  if (!added) return;
  // La liste est rangée par nom : on montre où il est arrivé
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
    toast(value ? tr('Archivé') : tr('Remis en vente'), 'ok', undefined, {
      label: tr('Annuler'),
      run: () => void setArchived(product, !value),
    });
}

/* ---- Champs ---- */
/** Sans identifiant : un nouveau */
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

/** Le serveur remplace tout le produit : on repart de sa dernière version */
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
  toast(field ? tr('Enregistré') : tr('Champ ajouté'));
}

async function removeField(product: Product, field: ProductField): Promise<void> {
  // Quelqu'un a pu le remplir depuis l'ouverture de la page : on recompte avant d'effacer
  if (!(await run('fields', readClients))) return;
  const count = filledCount(product, field);
  const ok =
    !count ||
    (await confirmAction({
      title: tr('Retirer {name} ?', { name: quoted(field.label) }),
      message: tr(
        '{count} {count:client l’a rempli : sa réponse est perdue|clients l’ont rempli : leurs réponses sont perdues}, même si tu recrées un champ du même nom.',
        { count },
      ),
      confirmLabel: tr('Retirer'),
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
    tr('Champ retiré'),
    'ok',
    undefined,
    // Sans réponse à perdre, le remettre ne coûte rien
    count
      ? undefined
      : { label: tr('Annuler'), run: () => void run('fields', () => saveFields(product.id, back)) },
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
    :title="tr('Ce que tu vends')"
    :text="
      tr(
        'Choisis-les dans les infos d’un client : sa vente et son devis se remplissent seuls. Ajoute-leur des champs, comme « Lien du site », pour retrouver les clients à qui il en manque un.',
      )
    "
  >
    <template v-if="products.length" #actions>
      <button type="button" class="btn primary" @click="editing = 'new'">
        <Icon name="plus" :size="18" />{{ tr('Ajouter un produit') }}
      </button>
    </template>

    <LoadState :ready="!!ready" :error="error" @retry="load">
      <EmptyState
        v-if="!products.length"
        :title="tr('Rien à vendre pour l’instant')"
        :text="tr('Commence par ce que tu vends le plus : un nom et un prix.')"
      >
        <button type="button" class="btn primary" @click="editing = 'new'">
          {{ tr('Ajouter un produit') }}
        </button>
      </EmptyState>

      <input
        v-if="activeProducts.length > 8 || text"
        v-model="text"
        type="search"
        class="search"
        :placeholder="tr('Chercher un produit')"
        :aria-label="tr('Chercher un produit')"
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
        {{ text ? tr('Aucun produit avec ces mots.') : tr('Rien en vente pour l’instant.') }}
      </p>

      <Fold
        v-if="archived.length"
        :title="tr('Archivés')"
        :count="archived.length"
        :hint="tr('Plus proposés, mais toujours sur les clients et les ventes qui les ont')"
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

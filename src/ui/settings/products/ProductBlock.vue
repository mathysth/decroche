<script setup lang="ts">
/**
 * Un produit et ses champs à remplir client par client : pour chaque champ, combien de clients l'ont, combien
 * l'attendent, et la liste des uns et des autres.
 */
import { computed } from 'vue';

import type { Product, ProductField } from '../../../shared/sales';
import { tr } from '../../../shared/i18n';
import { productFieldKey } from '../../../shared/views';
import Icon from '../../components/Icon.vue';
import UiMenu from '../../components/ui/UiMenu.vue';
import { plural } from '../../format';
import { MAX_FIELDS, productPriceText } from '../../products';
import { clientsWhere, countClients } from '../shared/clients';

const props = defineProps<{ product: Product }>();
const emit = defineEmits<{
  edit: [];
  archive: [archived: boolean];
  addField: [];
  editField: [field: ProductField];
  removeField: [field: ProductField];
}>();

const ACTIONS = computed(() => [
  { key: 'edit', label: tr('Modifier') },
  props.product.archived
    ? { key: 'restore', label: tr('Remettre en vente') }
    : { key: 'archive', label: tr('Archiver'), hint: tr('Tes clients et tes ventes le gardent') },
]);
function act(key: string): void {
  if (key === 'edit') emit('edit');
  else emit('archive', key === 'archive');
}

const FIELD_ACTIONS = [
  { key: 'edit', label: tr('Modifier') },
  { key: 'remove', label: tr('Retirer'), danger: true, separated: true },
];
function actOnField(key: string, field: ProductField): void {
  if (key === 'edit') emit('editField', field);
  else emit('removeField', field);
}

const buyers = computed(() => countClients({ products: [props.product.id] }));
const fields = computed(() =>
  props.product.fields.map((field) => {
    const side = (filled: boolean) => {
      const key = productFieldKey({ productId: props.product.id, fieldId: field.id, filled });
      const wanted = { productFields: [key] };
      return { count: countClients(wanted), to: clientsWhere(wanted) };
    };
    return { field, filled: side(true), empty: side(false) };
  }),
);
</script>

<template>
  <section class="cells" :aria-labelledby="`product-${product.id}`">
    <div class="cell head">
      <div class="label">
        <h2 :id="`product-${product.id}`">
          <button type="button" class="open" @click="emit('edit')">{{ product.name }}</button>
        </h2>
        <p class="facts">
          <span class="num">{{ productPriceText(product) }}</span>
          <RouterLink
            v-if="buyers"
            class="link above"
            :to="clientsWhere({ products: [product.id] })"
            >{{ tr('Prévu pour {clients}', { clients: plural(buyers, 'client') }) }}</RouterLink
          >
          <span v-else class="muted">{{ tr('Prévu pour personne encore') }}</span>
        </p>
        <small v-if="product.description" class="description">{{ product.description }}</small>
      </div>
      <span class="above">
        <UiMenu
          :items="ACTIONS"
          icon="more"
          button-class="btn ghost icon"
          align="end"
          :aria-label="tr('Autres actions pour {name}', { name: product.name })"
          @select="act"
        />
      </span>
    </div>

    <div v-for="{ field, filled, empty } in fields" :key="field.id" class="cell field-row">
      <div class="label">{{ field.label }}</div>
      <div v-if="buyers" class="state">
        <RouterLink v-if="filled.count" class="link done" :to="filled.to">
          {{
            empty.count
              ? tr('{count} {count:rempli|remplis}', { count: filled.count })
              : tr('Rempli pour tous')
          }}<span class="sr-only">, {{ field.label }}</span>
        </RouterLink>
        <RouterLink v-if="empty.count" class="link" :to="empty.to">
          {{ tr('{count} à remplir', { count: empty.count })
          }}<span class="sr-only">, {{ field.label }}</span>
        </RouterLink>
      </div>
      <UiMenu
        :items="FIELD_ACTIONS"
        icon="more"
        button-class="btn ghost icon"
        align="end"
        :aria-label="tr('Autres actions pour {name}', { name: field.label })"
        @select="actOnField($event, field)"
      />
    </div>

    <button
      v-if="product.fields.length < MAX_FIELDS"
      type="button"
      class="cell add"
      @click="emit('addField')"
    >
      <Icon name="plus" :size="17" />{{ tr('Ajouter un champ à remplir')
      }}<span class="sr-only">, {{ product.name }}</span>
    </button>
  </section>
</template>

<style scoped>
.head {
  align-items: flex-start;
  padding-block: var(--s4);
}

h2 {
  font-size: var(--fs-16);
  font-weight: 650;
}

/* Tout l'en-tête ouvre la fiche ; le lien et le menu restent au-dessus */
.open {
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  overflow-wrap: anywhere;
  cursor: pointer;
}

.open::after {
  content: '';
  position: absolute;
  inset: 0;
}

.head:has(.open:hover) {
  background: var(--raised);
}

.above {
  position: relative;
  z-index: 1;
}

.facts {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--s4);
  margin-top: 2px;
  color: var(--text-2);
  font-weight: 400;
}

.description {
  display: -webkit-box;
  margin-top: 2px;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.field-row > .label {
  font-weight: 400;
  overflow-wrap: anywhere;
}

.state {
  display: flex;
  flex: none;
  gap: var(--s4);
}

.state .link {
  min-width: 88px;
  text-align: right;
}

.done {
  color: var(--text-2);
}

.add {
  gap: var(--s2);
  color: var(--text-2);
}

.add:hover {
  color: var(--text);
}

@media (max-width: 860px) {
  .facts .link,
  .state .link {
    display: inline-flex;
    align-items: center;
    min-width: 0;
    min-height: 44px;
  }

  .facts {
    align-items: center;
  }

  /* Le nom et son menu, puis les nombres dessous */
  .field-row {
    flex-wrap: wrap;
    row-gap: 0;
  }

  .state {
    order: 1;
    width: 100%;
  }
}
</style>

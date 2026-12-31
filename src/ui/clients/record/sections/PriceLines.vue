<script setup lang="ts">
/** Les tarifs d'une salle : une ligne chacun, et Entrée passe à la suivante sans lâcher le clavier */
import { computed, nextTick, ref } from 'vue';

import { formatter } from '../../../../shared/base';
import { currentLocale, tr } from '../../../../shared/i18n';
import { eurosInput } from '../../../sales';
import {
  currencyOf,
  durationText,
  isBlank,
  MAX_PRICES,
  newPrice,
  priceName,
  readAmount,
  readDuration,
  type PriceDraft,
} from '../draft';
import { focusAt, removeWithUndo } from '../lines';
import Icon from '../../../components/Icon.vue';
import UnitInput from '../UnitInput.vue';

const props = defineProps<{ room: string; field: string; country: string }>();
const prices = defineModel<PriceDraft[]>({ required: true });

const currency = computed(() =>
  formatter(currentLocale()).currencySymbol(currencyOf(props.country)),
);

/** La ligne où l'on écrit : son prix n'est pas encore oublié, il arrive */
const current = ref<number | null>(null);
const isWrong = (price: PriceDraft): boolean =>
  price.key !== current.value && !isBlank(price) && Number.isNaN(readAmount(price.amount));

/** Dit comme on l'a compris : « 1h30 » devient « 1 h 30 » */
function tidy(price: PriceDraft): void {
  const [minutes, cents] = [readDuration(price.duration), readAmount(price.amount)];
  if (minutes) price.duration = durationText(minutes);
  if (!Number.isNaN(cents)) price.amount = eurosInput(cents);
}

const root = ref<HTMLElement | null>(null);
async function goTo(line: number): Promise<void> {
  await nextTick();
  root.value?.querySelectorAll('li')[line]?.querySelector('input')?.focus();
}
function add(): void {
  prices.value.push(newPrice());
  void goTo(prices.value.length - 1);
}
function onEnter(line: number): void {
  if (prices.value[line + 1]) void goTo(line + 1);
  else if (!isBlank(prices.value[line]!) && prices.value.length < MAX_PRICES) add();
}
function remove(line: number): void {
  if (isBlank(prices.value[line]!)) prices.value.splice(line, 1);
  else removeWithUndo(() => prices.value, line, tr('Tarif retiré'));
  void focusAt(root.value, '.remove, .add', line);
}
</script>

<template>
  <div ref="root" class="field" :data-field="field">
    <div class="head label">
      <span>{{ tr('Tarifs') }}</span>
      <template v-if="prices.length">
        <span class="column" aria-hidden="true">{{ tr('Durée') }}</span>
        <span class="column" aria-hidden="true">{{ tr('Prix') }}</span>
      </template>
    </div>
    <ul v-if="prices.length" class="list-plain">
      <li
        v-for="(price, line) in prices"
        :key="price.key"
        :data-field="`${field}.${line}`"
        @focusin="current = price.key"
        @focusout="current = null"
      >
        <input
          v-model="price.label"
          class="name"
          maxlength="80"
          autocomplete="off"
          :aria-label="tr('Nom du tarif, {room}', { room })"
          :placeholder="priceName(price)"
          @keydown.enter.prevent="onEnter(line)"
        />
        <input
          v-model="price.duration"
          autocomplete="off"
          :data-field="`${field}.${line}.duration`"
          :aria-label="tr('Durée du tarif {price}', { price: priceName(price) })"
          :aria-invalid="Number.isNaN(readDuration(price.duration))"
          :placeholder="durationText(60)"
          @change="tidy(price)"
          @keydown.enter.prevent="onEnter(line)"
        />
        <UnitInput
          v-model="price.amount"
          :unit="currency"
          :invalid="isWrong(price)"
          :data-field="`${field}.${line}.amount`"
          :aria-label="tr('Prix du tarif {price}', { price: priceName(price) })"
          @change="tidy(price)"
          @keydown.enter.prevent="onEnter(line)"
        />
        <button
          type="button"
          class="btn ghost icon remove"
          :aria-label="tr('Retirer le tarif {price}', { price: priceName(price) })"
          :title="tr('Retirer')"
          @click="remove(line)"
        >
          <Icon name="x" :size="17" />
        </button>
      </li>
    </ul>
    <button v-if="prices.length < MAX_PRICES" type="button" class="btn sm add" @click="add">
      <Icon name="plus" :size="16" />{{ tr('Ajouter un tarif') }}
    </button>
  </div>
</template>

<style scoped>
.head,
li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 96px 112px var(--control-h);
  gap: var(--s2);
}

ul {
  display: grid;
  gap: var(--s2);
}

.add {
  align-self: start;
}

@media (max-width: 860px) {
  /* Le nom sur toute la largeur, sa durée et son prix dessous */
  li {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) var(--control-h);
  }

  li + li {
    margin-top: var(--s2);
  }

  .name {
    grid-column: 1 / -1;
  }

  .head {
    display: block;
  }

  .column {
    display: none;
  }
}
</style>

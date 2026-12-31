<script setup lang="ts">
/** Une salle. Quand il y en a beaucoup, elle tient sur une ligne et s'ouvre d'un clic. */
import { computed, nextTick, ref } from 'vue';

import { formatter } from '../../../../shared/base';
import { currentLocale, tr } from '../../../../shared/i18n';
import {
  currencyOf,
  isBlank,
  MAX_EQUIPMENT,
  readAmount,
  readCount,
  roomName,
  type RoomDraft,
} from '../draft';
import ChipsInput from '../../../components/ChipsInput.vue';
import Icon from '../../../components/Icon.vue';
import UiField from '../../../components/UiField.vue';
import UiMenu from '../../../components/ui/UiMenu.vue';
import UnitInput from '../UnitInput.vue';
import PriceLines from './PriceLines.vue';

const props = defineProps<{
  index: number;
  country: string;
  /** Assez de salles pour les replier */
  foldable: boolean;
  /** Plus de place pour une salle de plus */
  full: boolean;
}>();
const room = defineModel<RoomDraft>({ required: true });
const emit = defineEmits<{ copy: []; remove: [] }>();

const name = computed(() => roomName(room.value, props.index));
const field = computed(() => `rooms.${props.index}`);
const open = computed(() => !props.foldable || room.value.open);

/** « 8 personnes, 25 m², 3 tarifs dès 12 € » */
const facts = computed(() => {
  const { capacity, surface, prices } = room.value;
  const [people, size] = [readCount(capacity), readCount(surface)];
  const amounts = prices.filter((price) => !isBlank(price)).map(({ amount }) => readAmount(amount));
  const lowest = Math.min(...amounts.filter((cents) => cents > 0));
  return [
    people && tr('{people} {people:personne|personnes}', { people }),
    size && tr('{size} m²', { size }),
    !amounts.length
      ? tr('pas de tarif')
      : Number.isFinite(lowest)
        ? tr('{count} {count:tarif|tarifs} dès {price}', {
            count: amounts.length,
            price: formatter(currentLocale()).cents(lowest, {
              currency: currencyOf(props.country),
              trimZeroCents: true,
            }),
          })
        : tr('{count} {count:tarif|tarifs}', { count: amounts.length }),
  ]
    .filter(Boolean)
    .join(', ');
});

/** Le bouton qui déplie laisse sa place à celui qui replie : le focus suit */
const toggler = ref<HTMLElement | null>(null);
async function toggle(): Promise<void> {
  room.value.open = !room.value.open;
  await nextTick();
  toggler.value?.focus();
}
</script>

<template>
  <li class="card" :class="{ closed: !open }" :data-field="field">
    <button
      v-if="!open"
      ref="toggler"
      type="button"
      class="line"
      aria-expanded="false"
      @click="toggle"
    >
      <span class="grow">
        <strong>{{ name }}</strong>
        <span class="muted small">{{ facts }}</span>
      </span>
      <Icon name="chevronDown" :size="18" class="muted" />
    </button>
    <template v-else>
      <div class="head">
        <input
          v-model="room.name"
          class="name"
          maxlength="80"
          autocomplete="off"
          :data-field="`${field}.name`"
          :aria-label="tr('Nom de la salle {number}', { number: index + 1 })"
          :placeholder="name"
        />
        <UiMenu
          :items="[
            { key: 'copy', label: tr('Dupliquer'), icon: 'copy', disabled: full },
            { key: 'remove', label: tr('Retirer'), icon: 'trash', danger: true, separated: true },
          ]"
          icon="more"
          align="end"
          button-class="btn ghost icon"
          :aria-label="tr('Autres actions sur {room}', { room: name })"
          @select="$event === 'copy' ? emit('copy') : emit('remove')"
        />
        <button
          v-if="foldable"
          ref="toggler"
          type="button"
          class="btn ghost icon"
          aria-expanded="true"
          :aria-label="tr('Replier {room}', { room: name })"
          :title="tr('Replier')"
          @click="toggle"
        >
          <Icon name="chevronDown" :size="18" class="up" />
        </button>
      </div>
      <div class="fields">
        <UiField :label="tr('Capacité')" :data-field="`${field}.capacity`">
          <UnitInput
            v-model="room.capacity"
            :unit="tr('{people:personne|personnes}', { people: readCount(room.capacity) || 2 })"
            :invalid="Number.isNaN(readCount(room.capacity))"
          />
        </UiField>
        <UiField :label="tr('Surface')" :data-field="`${field}.surfaceM2`">
          <UnitInput
            v-model="room.surface"
            unit="m²"
            :invalid="Number.isNaN(readCount(room.surface))"
          />
        </UiField>
      </div>
      <PriceLines
        v-model="room.prices"
        :room="name"
        :field="`${field}.prices`"
        :country="country"
      />
      <UiField :label="tr('Matériel')" group>
        <ChipsInput
          v-model="room.equipment"
          :label="tr('Matériel de {room}', { room: name })"
          :max="MAX_EQUIPMENT"
        />
      </UiField>
    </template>
  </li>
</template>

<style scoped>
li.card {
  display: grid;
  gap: var(--s4);
  margin: 0;
}

li.closed {
  padding: 0;
}

.line {
  display: flex;
  align-items: center;
  gap: var(--s3);
  width: 100%;
  min-height: 58px;
  padding: 10px 20px;
  border: 0;
  border-radius: var(--r-lg);
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.line:hover {
  background: var(--raised);
}

.line .grow {
  display: grid;
  gap: 2px;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.line svg {
  flex: none;
}

.head {
  display: flex;
  align-items: center;
  gap: 4px;
}

.name {
  flex: 1;
  font-weight: 600;
}

.up {
  transform: rotate(180deg);
}

.fields {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
</style>

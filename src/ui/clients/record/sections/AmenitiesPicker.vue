<script setup lang="ts">
/**
 * What a venue has: pills grouped by theme, and tobacco, where only one choice applies. It applies to the whole venue:
 * each room gets it when its page is created.
 */
import { tr } from '../../../../shared/i18n';
import {
  cleanAmenities,
  amenityGroups,
  SMOKING_VALUES,
  smokingLabel,
  type RecordAmenity,
} from '../../../../shared/amenities';

const props = defineProps<{ amenities: string[]; smoking: string | null }>();
const emit = defineEmits<{
  'update:amenities': [values: string[]];
  'update:smoking': [value: string | null];
}>();

function toggle(id: RecordAmenity): void {
  const others = props.amenities.filter((item) => item !== id);
  const added = others.length === props.amenities.length ? [id] : [];
  emit('update:amenities', cleanAmenities([...others, ...added]));
}
</script>

<template>
  <div class="amenities">
    <fieldset v-for="group in amenityGroups()" :key="group.id">
      <legend>{{ group.label }}</legend>
      <div class="chips">
        <button
          v-for="item in group.items"
          :key="item.id"
          type="button"
          class="chip sm"
          :aria-pressed="amenities.includes(item.id)"
          @click="toggle(item.id)"
        >
          {{ item.label }}
        </button>
      </div>
    </fieldset>
    <fieldset>
      <legend>{{ tr('Smoking') }}</legend>
      <div class="chips">
        <button
          v-for="value in SMOKING_VALUES"
          :key="value"
          type="button"
          class="chip sm"
          :aria-pressed="value === smoking"
          @click="emit('update:smoking', value === smoking ? null : value)"
        >
          {{ smokingLabel(value) }}
        </button>
      </div>
    </fieldset>
  </div>
</template>

<style scoped>
.amenities {
  display: grid;
  gap: var(--s5);
}

fieldset {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

legend {
  margin-bottom: var(--s2);
  padding: 0;
  color: var(--text-2);
  font-size: var(--fs-14);
  font-weight: 500;
}
</style>

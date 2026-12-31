<script setup lang="ts">
/** Des photos et, sous chacune, où elle va. La page où je l'ai trouvée dit souvent de quelle salle il s'agit. */
import { ref } from 'vue';

import { tr } from '../../../shared/i18n';
import PhotoTile from '../../components/PhotoTile.vue';
import UiSelect from '../../components/ui/UiSelect.vue';
import { focusAt } from './lines';
import { placesFor, type PhotoGroup, type Place, type PlacedPhoto } from './photo-places';

defineProps<{ photos: PlacedPhoto[]; groups: PhotoGroup[] }>();
const emit = defineEmits<{ open: [index: number]; move: [photo: PlacedPhoto, to: Place] }>();

const root = ref<HTMLElement | null>(null);
/** Une photo déplacée laisse sa place à la suivante : au clavier, on continue de ranger */
function move(photo: PlacedPhoto, to: Place, rank: number): void {
  emit('move', photo, to);
  void focusAt(root.value, '.ui-select', rank);
}
</script>

<template>
  <ul ref="root" class="list-plain">
    <li v-for="(photo, rank) in photos" :key="photo.url">
      <PhotoTile :photo="{ ...photo.view, caption: null }" @open="emit('open', photo.index)" />
      <UiSelect
        :model-value="photo.place"
        :options="placesFor(groups, photo.url)"
        size="sm"
        :aria-label="tr('Où va cette photo')"
        @change="move(photo, $event, rank)"
      />
    </li>
  </ul>
</template>

<style scoped>
ul {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: var(--s5) var(--s4);
}

li {
  display: grid;
  align-content: start;
  gap: var(--s2);
}
</style>

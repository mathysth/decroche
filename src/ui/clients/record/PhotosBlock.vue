<script setup lang="ts">
/** Ses photos, rangées comme sur sa page : celles de l'établissement, puis celles de chaque salle */
import { computed, ref } from 'vue';

import { tr } from '../../../shared/i18n';
import type { LeadDetail } from '../../../shared/types';
import Fold from '../../components/Fold.vue';
import { useLead } from '../../components/panel/context';
import PhotoViewer from '../../components/PhotoViewer.vue';
import { photoMarks } from '../../modules/registry';
import type { RecordDraft } from './draft';
import { groupsOf, movePhoto, placedPhotos, type Place, type PlacedPhoto } from './photo-places';
import PhotoGrid from './PhotoGrid.vue';

const draft = defineModel<RecordDraft>({ required: true });
const ctx = useLead();
const lead = computed(() => ctx.lead.value as LeadDetail);

const groups = computed(() => groupsOf(draft.value));
const photos = computed(() => placedPhotos(groups.value, lead.value, photoMarks(lead.value)));
const photosIn = (group: PlacedPhoto['group']) =>
  photos.value.filter((photo) => photo.group === group);
const shelves = computed(() => groups.value.filter(({ urls }) => urls.length));

const text = computed(() => {
  if (shelves.value.length)
    return tr(
      'La photo principale s’affiche en haut de sa page. Sous chaque photo, choisis où elle va.',
    );
  if (photos.value.length)
    return tr('Aucune n’est choisie pour sa page. Sous chaque photo, choisis où elle va.');
  return lead.value.collection
    ? tr('Je n’en ai pas trouvé sur son site. Il pourra mettre les siennes sur sa page.')
    : tr('Aucune pour l’instant : je les prends sur son site quand je le lis.');
});

/** Rien de choisi : elles sont déjà sous les yeux */
const othersOpen = ref(!shelves.value.length);
const move = (photo: PlacedPhoto, to: Place) => movePhoto(draft.value, photo.url, photo.place, to);
const opened = ref<number | null>(null);
</script>

<template>
  <section data-field="photos">
    <h2 class="section-title">{{ tr('Ses photos') }}</h2>
    <p class="muted">{{ text }}</p>
    <div v-for="group in shelves" :key="group.place" class="shelf">
      <h3>
        {{ group.title }}
        <span class="muted small num">{{
          tr('{count} sur {max}', { count: group.urls.length, max: group.max })
        }}</span>
      </h3>
      <PhotoGrid
        :photos="photosIn(group.place)"
        :groups="groups"
        @open="opened = $event"
        @move="move"
      />
    </div>
    <Fold
      v-if="photosIn('').length"
      v-model:open="othersOpen"
      small
      class="others"
      :title="tr('Les autres photos')"
      :count="photosIn('').length"
    >
      <PhotoGrid :photos="photosIn('')" :groups="groups" @open="opened = $event" @move="move" />
    </Fold>
    <PhotoViewer v-model:index="opened" :photos="photos.map(({ view }) => view)" />
  </section>
</template>

<style scoped>
.shelf {
  display: grid;
  gap: var(--s3);
  margin-top: var(--s5);
}

h3 span {
  margin-left: var(--s1);
  font-weight: 400;
}

.others {
  margin-top: var(--s4);
}

.others :deep(.body) {
  padding-left: 0;
}
</style>

<script setup lang="ts">
/** Ce qu'on demande en plus à une base de lieux, avec ses mots à elle : tags d'OpenStreetMap, catégories des autres */
import { computed } from 'vue';

import { kindPlural, leadKinds, tr } from '../../../../../sdk/ui';

import type { SourcesConfig } from '../../../shared/types';
import { extraOf, withExtra, type TaggedSource } from './terms';
import TermsCell from './TermsCell.vue';
import type { SourcesChange } from './use-sources';

const props = defineProps<{
  source: TaggedSource;
  config: SourcesConfig;
  save: (change: SourcesChange) => Promise<void>;
}>();

const HELP: Record<TaggedSource, string> = {
  osm: tr('Des tags, comme amenity=theatre. La liste est sur le wiki d’OpenStreetMap.'),
  overture: tr('Des catégories, en minuscules et en anglais, comme music_venue.'),
  foursquare: tr('Un morceau du nom de la catégorie, comme Concert Hall.'),
};
/** Autant que le serveur en accepte */
const MAX = { osm: 15, overture: 30, foursquare: 30 } as const;

const extra = computed(() => extraOf(props.source, props.config));
const saveList = (kind: string) => (terms: string[]) =>
  props.save((config) =>
    withExtra(props.source, config, { ...extraOf(props.source, config), [kind]: terms }),
  );
</script>

<template>
  <section>
    <h2 class="section-title">{{ tr('Chercher autre chose en plus') }}</h2>
    <p class="muted">{{ HELP[source] }}</p>
    <div class="cells">
      <TermsCell
        v-for="{ id } in leadKinds()"
        :key="id"
        :label="tr('Pour les {kinds}', { kinds: kindPlural(id).toLowerCase() })"
        :terms="extra[id] ?? []"
        :max="MAX[source]"
        :save="saveList(id)"
      />
    </div>
  </section>
</template>

<style scoped>
.muted {
  margin-bottom: var(--s3);
}
</style>

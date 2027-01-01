<script setup lang="ts">
/** What we additionally ask a place database, in its own words: OpenStreetMap tags, categories for the others */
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
  osm: tr('Tags, like amenity=theatre. The list is on the OpenStreetMap wiki.'),
  overture: tr('Categories, in lower case and in English, like music_venue.'),
  foursquare: tr('Part of the category’s name, like Concert Hall.'),
};
/** As many as the server accepts */
const MAX = { osm: 15, overture: 30, foursquare: 30 } as const;

const extra = computed(() => extraOf(props.source, props.config));
const saveList = (kind: string) => (terms: string[]) =>
  props.save((config) =>
    withExtra(props.source, config, { ...extraOf(props.source, config), [kind]: terms }),
  );
</script>

<template>
  <section>
    <h2 class="section-title">{{ tr('Search for something else too') }}</h2>
    <p class="muted">{{ HELP[source] }}</p>
    <div class="cells">
      <TermsCell
        v-for="{ id } in leadKinds()"
        :key="id"
        :label="tr('For {kinds}', { kinds: kindPlural(id).toLowerCase() })"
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

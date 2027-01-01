<script setup lang="ts">
/** Add a source: three ways, from the simplest to plug in to the most open-ended */
import { Icon, SectionPage } from '../../../../../../sdk/components';
import { tr } from '../../../../../../sdk/ui';

const WAYS = [
  {
    to: '/find/import',
    label: tr('A file'),
    hint: tr('A list you already have, from Excel or another tool. You import it once.'),
  },
  {
    to: '/settings/sources/add/api',
    label: tr('An API'),
    hint: tr('A directory or a service that answers at an address, with or without a key.'),
  },
  {
    to: '/settings/modules',
    label: tr('A service'),
    hint: tr(
      'A remote module that suggests clients, written by you or someone else. You plug it in from Modules, then it shows up in Sources by itself.',
    ),
  },
];
</script>

<template>
  <SectionPage
    :title="tr('Add a source')"
    :text="
      tr(
        'It will be used in every search, next to the others. Its name stays on the clients it finds.',
      )
    "
    :back="{ to: '/settings/sources', label: tr('Sources') }"
  >
    <nav class="cells" :aria-label="tr('Add a source')">
      <RouterLink v-for="{ to, label, hint } in WAYS" :key="to" class="cell" :to="to">
        <span class="label">
          {{ label }}
          <small>{{ hint }}</small>
        </span>
        <Icon name="chevronRight" :size="18" />
      </RouterLink>
    </nav>
  </SectionPage>
</template>

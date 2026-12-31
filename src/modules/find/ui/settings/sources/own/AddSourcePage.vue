<script setup lang="ts">
/** Ajouter une source : trois façons, de la plus simple à brancher à la plus libre */
import { Icon, SectionPage } from '../../../../../../sdk/components';
import { tr } from '../../../../../../sdk/ui';

const WAYS = [
  {
    to: '/find/import',
    label: tr('Un fichier'),
    hint: tr('Une liste que tu as déjà, d’Excel ou d’un autre logiciel. Tu l’importes une fois.'),
  },
  {
    to: '/settings/sources/add/api',
    label: tr('Une API'),
    hint: tr('Un annuaire ou un service qui répond à une adresse, avec ou sans clé.'),
  },
  {
    to: '/settings/modules',
    label: tr('Un service'),
    hint: tr(
      'Un module distant qui propose des clients, écrit par toi ou par quelqu’un d’autre. Il se branche dans Modules, puis apparaît tout seul dans Sources.',
    ),
  },
];
</script>

<template>
  <SectionPage
    :title="tr('Ajouter une source')"
    :text="
      tr(
        'Elle servira à chaque recherche, à côté des autres. Son nom reste sur les clients qu’elle trouve.',
      )
    "
    :back="{ to: '/settings/sources', label: tr('Sources') }"
  >
    <nav class="cells" :aria-label="tr('Ajouter une source')">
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

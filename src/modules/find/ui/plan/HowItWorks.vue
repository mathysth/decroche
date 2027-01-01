<script setup lang="ts">
/** How it searches and verifies, opened on demand: trust is earned by saying it, not by displaying it everywhere */
import { tr } from '../../../../sdk/ui';

const STEPS = [
  tr('Je cherche sur internet, dans les annuaires et dans des bases de lieux gratuites.'),
  tr(
    'Je lis le site de chaque lieu et je vérifie tes critères un par un. Je regarde aussi toujours trois choses : il est ouvert, c’est le genre de client que tu cherches, il est dans la zone.',
  ),
  tr('Je contrôle son site, son numéro, son e-mail et, en France, son entreprise au registre.'),
  tr('Tu tries. Ce que tu gardes devient un client, ce que tu écartes m’apprend ce que tu veux.'),
];
</script>

<template>
  <details class="how">
    <summary>{{ tr('Comment je cherche et je vérifie') }}</summary>
    <ol>
      <li v-for="step in STEPS" :key="step">{{ step }}</li>
    </ol>
    <p>
      {{
        tr(
          'L’IA se paie pour chaque lieu lu et vérifié. Je te donne une estimation avec le plan, et la recherche ne part pas avant que tu dises oui.',
        )
      }}
    </p>
  </details>
</template>

<style scoped>
summary {
  width: fit-content;
  color: var(--text-2);
  font-size: var(--fs-14);
  cursor: pointer;
}

summary:hover {
  color: var(--text);
}

ol {
  display: grid;
  gap: 8px;
  max-width: 62ch;
  margin: var(--s4) 0 var(--s3);
  padding-left: 20px;
}

li::marker {
  color: var(--muted);
}

p {
  max-width: 62ch;
  color: var(--muted);
}
</style>

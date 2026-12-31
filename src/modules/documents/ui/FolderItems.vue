<script setup lang="ts">
/** Les dossiers, un par client. On les ouvre, ou on y dépose un fichier. */
import { Icon } from '../../../sdk/components';
import { tr } from '../../../sdk/ui';
import { view, type Folder } from './documents';

defineProps<{
  folders: (Folder & { count: number })[];
  /** Celui au-dessus duquel on tient un fichier */
  target?: number | null;
}>();
</script>

<template>
  <ul :class="view" :aria-label="tr('Dossiers')">
    <li v-for="{ id, name, count } in folders" :key="id">
      <RouterLink
        :to="`/documents/${id}`"
        :data-folder="id"
        :data-name="name"
        :class="{ target: target === id }"
        draggable="false"
      >
        <Icon name="folder" :size="20" />
        <span class="label">
          <span class="ellipsis" :title="name">{{ name }}</span>
          <small>{{
            count ? tr('{count} {count:fichier|fichiers}', { count }) : tr('Vide')
          }}</small>
        </span>
      </RouterLink>
    </li>
  </ul>
</template>

<style scoped>
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

li {
  min-width: 0;
}

a {
  display: flex;
  align-items: center;
  gap: 0 var(--s3);
  min-height: 56px;
  padding: 0 var(--s4);
  color: inherit;
  text-decoration: none;
  transition: background-color var(--t-fast);
}

/* Le dossier ne prend rien pour lui : c'est toujours lui qu'on vise */
a > * {
  pointer-events: none;
}

svg {
  flex: none;
  fill: currentColor;
  color: var(--text-2);
}

.label {
  display: grid;
  flex: 1;
  min-width: 0;
  font-weight: 500;
  line-height: 1.35;
}

small {
  color: var(--muted);
  font-size: var(--fs-13);
  font-weight: 400;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: var(--s3) var(--s4);
}

.grid a {
  min-height: 64px;
  border-radius: var(--r);
  background: var(--sunken);
}

.list a {
  padding: 0 var(--s4) 0 var(--s3);
}

.list li + li {
  border-top: 1px solid var(--line-soft);
}

.list .label {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--s4);
}

a.target {
  background: var(--raised);
  box-shadow: inset 0 0 0 2px var(--text);
}

@media (hover: hover) {
  .grid a:hover {
    background: var(--raised);
  }

  .list a:hover {
    background: var(--hover);
  }
}

@media (max-width: 860px) {
  .grid {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s2);
  }
}
</style>

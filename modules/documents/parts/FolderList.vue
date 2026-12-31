<script setup>
/** Les dossiers, un par client. On les ouvre, ou on y dépose un fichier. */
import { t } from 'decroche';

import { view } from '../store.js';

defineProps({
  folders: { type: Array, required: true },
  /** Celui au-dessus duquel on tient un fichier */
  target: { type: Number, default: null },
});
</script>

<template>
  <ul :class="view" :aria-label="t('Dossiers')">
    <li v-for="{ id, name, count } in folders" :key="id">
      <Link
        :to="String(id)"
        class="folder"
        :class="{ target: target === id }"
        :data-folder="id"
        :data-name="name"
        draggable="false"
      >
        <Icon name="folder" :size="20" />
        <span class="label">
          <span class="ellipsis" :title="name">{{ name }}</span>
          <small>{{ count ? t('{count} {count:fichier|fichiers}', { count }) : t('Vide') }}</small>
        </span>
      </Link>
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

.folder {
  display: flex;
  align-items: center;
  gap: 0 var(--s3);
  min-height: 56px;
  padding: 0 var(--s4) 0 var(--s3);
  color: inherit;
  text-decoration: none;
}

/* Le dossier ne prend rien pour lui : c'est toujours lui qu'on vise */
.folder > * {
  pointer-events: none;
}

.folder svg {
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

.grid .folder {
  min-height: 64px;
  padding: 0 var(--s4);
  border-radius: var(--r);
  background: var(--sunken);
}

.list li + li {
  border-top: 1px solid var(--line-soft);
}

.list .label {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--s4);
}

ul .folder.target {
  background: var(--raised);
  box-shadow: inset 0 0 0 2px var(--text);
}

@media (hover: hover) {
  .folder:hover {
    background: var(--hover);
  }

  .grid .folder:hover {
    background: var(--raised);
  }
}

@media (max-width: 860px) {
  .grid {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s2);
  }
}
</style>

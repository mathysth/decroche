<script setup lang="ts">
/** Un nom, une valeur : les détails qui s'ouvrent sous la carte d'un lieu */
import type { Fact } from './candidate';

defineProps<{ rows: Fact[] }>();
</script>

<template>
  <dl>
    <div v-for="(row, index) in rows" :key="index">
      <dt>{{ row.label }}</dt>
      <dd>
        <template v-for="part in row.parts" :key="part.href ?? part.text">
          <a v-if="part.href" :href="part.href" target="_blank" rel="noopener noreferrer">{{
            part.text
          }}</a>
          <span v-else>{{ part.text }}</span>
        </template>
      </dd>
    </div>
  </dl>
</template>

<style scoped>
dl {
  display: grid;
  gap: 6px;
  font-size: var(--fs-14);
}

dl > div {
  display: grid;
  grid-template-columns: 132px minmax(0, 1fr);
  gap: 0 var(--s4);
}

dt {
  color: var(--muted);
}

dd {
  display: flex;
  flex-wrap: wrap;
  gap: 2px var(--s3);
  overflow-wrap: anywhere;
}

dd > * {
  min-width: 0;
}

@media (max-width: 480px) {
  dl > div {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

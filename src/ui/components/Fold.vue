<script lang="ts">
/** Parties laissées ouvertes : elles le restent sur la fiche suivante */
const opened = new Set<string>();
</script>

<script setup lang="ts">
/** Ce qui peut attendre un clic de plus : un titre qui s'ouvre sur place */
import Icon from './Icon.vue';

const props = defineProps<{
  title: string;
  hint?: string;
  count?: number;
  /** Retient qu'on l'a ouverte, d'une fiche à l'autre */
  name?: string;
  /** Dans une fiche ou un panneau : titre plus petit, contenu aéré */
  small?: boolean;
}>();
const open = defineModel<boolean>('open', { default: false });
if (props.name && opened.has(props.name)) open.value = true;

/** Au clic seulement : une partie ouverte d'office ne s'ouvre pas aussi sur les fiches suivantes */
function remember(): void {
  if (!props.name) return;
  if (open.value) opened.delete(props.name);
  else opened.add(props.name);
}
</script>

<template>
  <details
    class="fold"
    :class="{ small }"
    :open="open"
    @toggle="open = ($event.currentTarget as HTMLDetailsElement).open"
  >
    <summary @click="remember">
      <Icon name="chevronRight" :size="18" />
      <component :is="small ? 'h3' : 'h2'" class="section-title">{{ title }}</component>
      <span v-if="count" class="muted num">{{ count }}</span>
      <span v-if="hint" class="hint muted ellipsis">{{ hint }}</span>
    </summary>
    <div v-if="small" class="body"><slot /></div>
    <slot v-else />
  </details>
</template>

<style scoped>
.fold:not(.small) {
  margin-top: var(--s6);
}

.fold:not(.small) + .fold {
  margin-top: var(--s1);
}

.fold[open]:not(.small, :last-child) {
  margin-bottom: var(--s6);
}

summary {
  display: flex;
  align-items: center;
  gap: var(--s2);
  width: fit-content;
  max-width: 100%;
  min-height: 44px;
  margin-left: -5px;
  padding-right: var(--s2);
  border-radius: var(--r-sm);
  list-style: none;
  cursor: pointer;
}

summary::-webkit-details-marker {
  display: none;
}

summary svg {
  flex: none;
  color: var(--muted);
  transition: transform var(--t-mid) var(--ease);
}

.fold[open] > summary svg {
  transform: rotate(90deg);
}

.section-title {
  margin: 0;
}

.small .section-title {
  font-size: var(--fs-15);
}

/* La place manque : c'est la précision qui se coupe, pas le titre */
.section-title:has(~ .hint) {
  flex: none;
}

.hint {
  font-size: var(--fs-14);
}

.body {
  display: grid;
  gap: var(--s3);
  padding: var(--s1) 0 var(--s4) 22px;
}
</style>

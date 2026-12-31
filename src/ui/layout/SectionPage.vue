<script setup lang="ts">
/** Page d'une section : un titre, une phrase, puis le contenu. C'est elle qui défile. */
import { inject } from 'vue';

import Icon from '../components/Icon.vue';
import { SECTION } from './layout';

defineProps<{
  title: string;
  /** Une phrase qui dit à quoi sert la page ; rien si le titre suffit */
  text?: string;
  /** Page d'un niveau au-dessus dans la section (un concurrent → « Concurrents ») */
  back?: { to: string; label: string };
  /** Texte et réglages : 780 px ; tableaux et graphiques : 1160 px */
  wide?: boolean;
}>();

const section = inject(SECTION, null);
</script>

<template>
  <div class="scroll" data-scroll>
    <div class="page" :class="{ narrow: !wide }">
      <RouterLink v-if="back" :to="back.to" class="back"
        ><Icon name="chevronLeft" :size="20" />{{ back.label }}</RouterLink
      >
      <RouterLink v-else-if="section" :to="section.root" class="back phone"
        ><Icon name="chevronLeft" :size="20" />{{ section.title }}</RouterLink
      >
      <header class="page-head">
        <div class="grow">
          <slot name="title"
            ><h1>{{ title }}</h1></slot
          >
          <p v-if="text || $slots.text">
            <slot name="text">{{ text }}</slot>
          </p>
        </div>
        <div v-if="$slots.actions" class="row"><slot name="actions" /></div>
      </header>
      <slot />
    </div>
  </div>
</template>

<style scoped>
.back {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 36px;
  margin: -8px 0 6px -6px;
  padding-right: 8px;
  color: var(--muted);
}

.back:hover {
  color: var(--text);
}

.back.phone {
  display: none;
}

@media (max-width: 860px) {
  .back,
  .back.phone {
    display: inline-flex;
    min-height: 44px;
  }
}
</style>

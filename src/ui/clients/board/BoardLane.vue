<script setup lang="ts">
/** Une étape et ses clients. Repliée, elle n'est plus qu'un nom, mais on peut encore y déposer une carte. */
import { ref } from 'vue';

import { tr } from '../../../shared/i18n';
import Icon from '../../components/Icon.vue';
import { leadsLoaded } from '../../leads';
import type { Step } from '../../pipeline';
import { selecting } from '../selection';
import { useMore } from './more';

const props = defineProps<{
  step: Step;
  count: number;
  narrow: boolean;
  /** Son nom la replie et la rouvre */
  foldable: boolean;
  /** Une carte est au-dessus : la lâcher la déplace ici */
  aimed: boolean;
}>();
const emit = defineEmits<{ fold: [] }>();

const box = ref<HTMLElement | null>(null);
const { limit, end } = useMore(box, () => props.count, 40);
</script>

<template>
  <section
    class="lane"
    :class="{ narrow, aimed, lost: step.lost }"
    :data-step="step.key"
    :aria-label="step.label"
  >
    <h2>
      <component
        :is="foldable ? 'button' : 'span'"
        class="name"
        :type="foldable ? 'button' : undefined"
        :aria-expanded="foldable ? !narrow : undefined"
        :title="foldable ? (narrow ? tr('Ouvrir') : tr('Replier')) : undefined"
        @click="foldable && emit('fold')"
      >
        <span class="status-dot" :style="{ background: step.color }"></span>
        <span class="ellipsis">{{ step.label }}</span>
        <span v-if="leadsLoaded" class="count">{{ count }}</span>
        <Icon v-if="foldable && !narrow" name="chevronLeft" :size="16" />
      </component>
    </h2>
    <ul v-if="!narrow" ref="box" class="scroll clients" :class="{ selecting }">
      <slot :limit="limit"></slot>
      <template v-if="!leadsLoaded">
        <li v-for="n in 3" :key="n" class="ghost"></li>
      </template>
      <li v-else-if="!count" class="nobody">
        <span class="by-hand">{{ tr('Personne ici. Glisse un client pour l’y mettre.') }}</span>
        <span class="by-touch">{{ tr('Personne ici.') }}</span>
      </li>
      <li ref="end" aria-hidden="true"></li>
    </ul>
  </section>
</template>

<style scoped>
.lane {
  display: flex;
  flex: 1 0 232px;
  flex-direction: column;
  min-width: 0;
  max-width: 380px;
  min-height: 0;
  border-radius: var(--r-lg);
}

.aimed {
  outline: 2px solid var(--text);
  outline-offset: -2px;
  background: var(--hover);
}

h2 {
  flex: none;
  font-size: var(--fs-14);
  font-weight: 600;
  letter-spacing: 0;
}

.name {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  height: 40px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--r-lg);
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
}

button.name {
  cursor: pointer;
}

.name:focus-visible {
  outline-offset: -2px;
}

.count {
  color: var(--muted);
  font-weight: 400;
}

/* Replier : toujours visible pour les perdus, au survol pour les autres */
.name svg {
  flex: none;
  margin-left: auto;
  color: var(--muted);
}

@media (hover: hover) {
  .lane:not(.lost) .name:not(:hover, :focus-visible) svg {
    opacity: 0;
  }
}

.clients {
  display: grid;
  align-content: start;
  gap: 8px;
  margin: 0;
  padding: 0 6px 16px;
  list-style: none;
  /* Le geste de côté passe d'une colonne à l'autre */
  overscroll-behavior-x: auto;
}

/* Sous la barre des clients choisis */
.selecting {
  padding-bottom: 90px;
}

.ghost {
  height: 76px;
  border-radius: 16px;
  background: var(--sunken);
}

.nobody {
  padding: 4px 6px;
  color: var(--muted);
  font-size: var(--fs-14);
}

.by-touch {
  display: none;
}

@media (hover: none) {
  .by-hand {
    display: none;
  }

  .by-touch {
    display: inline;
  }
}

/* ---- Repliée : son nom debout, sur toute la hauteur ---- */
.narrow {
  flex: 0 0 44px;
}

.narrow h2 {
  flex: 1;
  min-height: 0;
}

.narrow .name {
  justify-content: flex-start;
  width: 44px;
  height: 100%;
  padding: 14px 0;
  writing-mode: vertical-rl;
}

button.name:hover {
  background: var(--hover);
}

.narrow button.name {
  background: var(--sunken);
}

.narrow button.name:hover {
  background: var(--raised);
}

@media (max-width: 860px) {
  .lane {
    flex: 0 0 calc(100vw - 48px);
    max-width: none;
    scroll-snap-align: start;
  }

  /* Les noms sont au-dessus, tous sur une ligne */
  h2 {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .clients {
    padding: 4px 0 16px;
  }
}
</style>

<script setup lang="ts">
/**
 * Le combiné des boutons : plus épais que celui du logo, pour rester lisible à 16 pixels. Levé : on se parle. Posé
 * (`down`) : personne n'a répondu.
 */
withDefaults(defineProps<{ size?: number; down?: boolean }>(), { size: 22, down: false });
</script>

<template>
  <svg
    class="handset"
    :class="{ down }"
    :width="size"
    :height="size"
    viewBox="-52 -72 104 104"
    aria-hidden="true"
  >
    <g class="lift">
      <path
        d="M-41.7 -19.4A81 81 0 0 1 41.7 -19.4"
        fill="none"
        stroke="currentColor"
        stroke-width="22"
      />
      <rect
        v-for="turn in [-31, 31]"
        :key="turn"
        x="-20"
        y="-42"
        width="40"
        height="44"
        rx="13"
        fill="currentColor"
        :transform="`rotate(${turn} 0 50)`"
      />
    </g>
  </svg>
</template>

<style>
/* Pas de portée : `.btn.call:hover` (app.css) fait sonner le combiné */
.handset {
  flex: none;
  overflow: visible;
}

.handset .lift {
  transform: rotate(-45deg);
  transform-origin: 0 -20px;
  transition: transform 0.4s var(--spring);
}

.handset.down .lift {
  transform: translateY(4px) scale(0.86);
}
</style>

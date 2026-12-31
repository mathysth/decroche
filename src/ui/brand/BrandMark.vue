<script setup lang="ts">
/** Le signe : posé, un téléphone ; décroché, un « é ». `still` : positions en attributs, pour l'export SVG. */
import { CUP, CUP_TURN, HANDLE, HANDLE_STROKE, LETTER_E, LIFT, LIFT_ATTR, STROKE } from './word';

withDefaults(defineProps<{ size?: number; up?: boolean; ringing?: boolean; still?: boolean }>(), {
  size: 40,
  up: true,
  ringing: false,
  still: false,
});
</script>

<template>
  <svg
    class="brand-mark"
    :class="{ ringing }"
    :width="size"
    :height="size * 1.26"
    viewBox="-66 -61 132 166"
    aria-hidden="true"
  >
    <path
      :d="LETTER_E"
      fill="none"
      stroke="currentColor"
      :stroke-width="STROKE"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <g
      class="hand"
      v-bind="
        still
          ? { transform: up ? LIFT_ATTR : undefined }
          : { style: { transform: up ? LIFT : 'none' } }
      "
    >
      <g class="shake">
        <path :d="HANDLE" fill="none" stroke="currentColor" :stroke-width="HANDLE_STROKE" />
        <rect
          v-for="side in [-1, 1]"
          :key="side"
          v-bind="CUP"
          fill="currentColor"
          :transform="`rotate(${side * CUP_TURN} 0 50)`"
        />
      </g>
    </g>
  </svg>
</template>

<style scoped>
.brand-mark {
  flex: none;
  overflow: visible;
}

.hand {
  transform-origin: 0 -20px;
  transition: transform 0.55s var(--spring);
}

.shake {
  transform-origin: 0 -20px;
}

.ringing .shake {
  animation: brand-ring 0.09s infinite alternate linear;
}

@keyframes brand-ring {
  from {
    transform: rotate(-5deg) translateY(-3px);
  }

  to {
    transform: rotate(5deg) translateY(-3px);
  }
}
</style>

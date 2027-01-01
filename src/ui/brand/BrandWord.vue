<script setup lang="ts">
/** The word. `up`: handset off the hook, hence acute accent. `still`: positions as attributes, for SVG export. */
import {
  CUP,
  CUP_TURN,
  E_AT,
  HANDLE,
  HANDLE_STROKE,
  LETTERS,
  LIFT,
  LIFT_ATTR,
  STROKE,
  WIDTH,
} from './word';

withDefaults(defineProps<{ up?: boolean; ringing?: boolean; still?: boolean }>(), {
  up: true,
  ringing: false,
  still: false,
});
</script>

<template>
  <svg
    class="brand-word"
    :class="{ ringing }"
    :viewBox="`0 -62 ${WIDTH} 168`"
    role="img"
    aria-label="Décroche"
  >
    <g
      fill="none"
      stroke="currentColor"
      :stroke-width="STROKE"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path v-for="letter in LETTERS" :key="letter" :d="letter" />
    </g>
    <g :transform="`translate(${E_AT} 0)`">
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
    </g>
  </svg>
</template>

<style scoped>
.brand-word {
  overflow: visible;
  width: 100%;
  height: auto;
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

<script setup lang="ts">
/**
 * Case à cocher : bouton `role="checkbox"`, Espace pour cocher, état « partiel » pour « tout sélectionner ».
 * Avec un libellé (slot ou `label`), toute la ligne est cliquable.
 */
const props = defineProps<{
  modelValue: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  label?: string;
  /** Libellé lu par les lecteurs d'écran quand rien n'est affiché à côté */
  ariaLabel?: string;
  hint?: string;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>();

function toggle(): void {
  if (!props.disabled) emit('update:modelValue', props.indeterminate ? true : !props.modelValue);
}
</script>

<template>
  <span class="ui-check" :class="{ disabled, labelled: label || $slots.default }">
    <button
      type="button"
      role="checkbox"
      class="box"
      :class="{ on: modelValue || indeterminate }"
      :aria-checked="indeterminate ? 'mixed' : modelValue"
      :aria-label="ariaLabel ?? label"
      :disabled="disabled"
      @click.stop="toggle"
    >
      <svg v-if="indeterminate" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8h8" /></svg>
      <svg v-else-if="modelValue" viewBox="0 0 16 16" aria-hidden="true">
        <path d="m3.5 8.5 3 3 6-7" />
      </svg>
    </button>
    <span v-if="label || $slots.default" class="text" @click.stop="toggle">
      <span class="label"
        ><slot>{{ label }}</slot></span
      >
      <span v-if="hint" class="hint">{{ hint }}</span>
    </span>
  </span>
</template>

<style scoped>
.ui-check {
  display: inline-flex;
  align-items: flex-start;
  gap: 10px;
  vertical-align: middle;
}

.ui-check.labelled {
  cursor: pointer;
}

.ui-check.disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.box {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 20px;
  height: 20px;
  margin: 1px 0;
  padding: 0;
  border: 1.5px solid var(--line-control);
  border-radius: 7px;
  background: var(--surface);
  color: var(--on-primary);
  cursor: pointer;
  transition:
    background-color var(--t-fast) var(--ease),
    border-color var(--t-fast) var(--ease);
}

.box:hover:not(:disabled) {
  border-color: var(--text);
}

.box.on {
  border-color: var(--primary);
  background: var(--primary);
}

.box:disabled {
  cursor: not-allowed;
}

.box svg {
  width: 13px;
  height: 13px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.4;
}

.hint {
  color: var(--muted);
  font-size: var(--fs-13);
}

/* Téléphone : cible de 44 px autour de la case (l'écart part du bord intérieur) */
@media (max-width: 860px) {
  .box {
    position: relative;
  }

  .box::after {
    content: '';
    position: absolute;
    inset: -13.5px;
  }
}
</style>

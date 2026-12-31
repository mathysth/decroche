<script setup lang="ts">
/** Interrupteur : un réglage qui prend effet tout de suite (activer une source, une boîte d'envoi) */
const props = defineProps<{
  modelValue: boolean;
  disabled?: boolean;
  label?: string;
  ariaLabel?: string;
  hint?: string;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>();

function toggle(): void {
  if (!props.disabled) emit('update:modelValue', !props.modelValue);
}
</script>

<template>
  <span class="ui-switch" :class="{ disabled, labelled: label || $slots.default }">
    <button
      type="button"
      role="switch"
      class="track"
      :class="{ on: modelValue }"
      :aria-checked="modelValue"
      :aria-label="ariaLabel ?? label"
      :disabled="disabled"
      @click.stop="toggle"
    >
      <span class="thumb" aria-hidden="true"></span>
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
.ui-switch {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  vertical-align: middle;
}

.ui-switch.labelled {
  cursor: pointer;
}

.ui-switch.disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.track {
  position: relative;
  flex: none;
  width: 46px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 14px;
  background: var(--line-control);
  cursor: pointer;
  transition: background-color var(--t-mid) var(--ease);
}

.track.on {
  background: var(--primary);
}

.track:disabled {
  cursor: not-allowed;
}

.thumb {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--surface);
  box-shadow: var(--shadow-sm);
  transition: transform var(--t-mid) var(--ease);
}

.track.on .thumb {
  transform: translateX(18px);
}

.text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.4;
}

.label {
  font-weight: 500;
}

.hint {
  color: var(--muted);
  font-size: var(--fs-13);
}

/* Téléphone : cible de 44 px autour de l'interrupteur */
@media (max-width: 860px) {
  .track::after {
    content: '';
    position: absolute;
    inset: -8px 0;
  }
}
</style>

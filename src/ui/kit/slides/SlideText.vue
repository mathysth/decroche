<script setup lang="ts">
/** Un texte qu'on corrige là où il se lit. `lines` : une ligne par point, Entrée en ajoute un. */
import { computed, nextTick, onMounted, ref, watch } from 'vue';

const props = defineProps<{
  modelValue: string | readonly string[] | undefined;
  placeholder: string;
  editable: boolean;
  lines?: boolean;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: string | string[]] }>();

const el = ref<HTMLElement | null>(null);
/** Une liste montre ses puces ; un clic la change en texte, une ligne par point */
const typing = ref(false);
async function type(): Promise<void> {
  if (!props.editable) return;
  typing.value = true;
  await nextTick();
  show();
  el.value?.focus();
}
function leave(): void {
  typing.value = false;
  show();
}
const text = computed(() =>
  typeof props.modelValue === 'string' ? props.modelValue : (props.modelValue ?? []).join('\n'),
);
/** Écrit à la main : Vue ne redessine pas sous le curseur */
const show = () => {
  if (el.value && el.value.innerText !== text.value) el.value.innerText = text.value;
};
onMounted(show);
watch(text, () => {
  if (document.activeElement !== el.value) show();
});
function onInput(): void {
  const typed = el.value!.innerText.replace(/\n$/, '');
  emit('update:modelValue', props.lines ? typed.split('\n') : typed);
}
</script>

<template>
  <ul
    v-if="lines && text && !typing"
    :tabindex="editable ? 0 : undefined"
    :aria-label="editable ? placeholder : undefined"
    @click="type"
    @focus="type"
  >
    <li v-for="(line, index) in modelValue" :key="index">{{ line }}</li>
  </ul>
  <div
    v-else-if="editable"
    ref="el"
    class="write"
    :class="{ lines, blank: !text }"
    contenteditable="plaintext-only"
    role="textbox"
    :aria-multiline="lines ? 'true' : undefined"
    :aria-label="placeholder"
    :data-placeholder="placeholder"
    @input="onInput"
    @keydown.stop
    @blur="leave"
  ></div>
  <div v-else class="write">{{ text }}</div>
</template>

<style scoped>
.write {
  min-width: 1em;
  min-height: 1.2em;
  border-radius: 0.2em;
  outline-offset: 0.2em;
  white-space: pre-wrap;
}

.write.blank::before {
  content: attr(data-placeholder);
  opacity: 0.5;
  pointer-events: none;
}

ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

li,
.lines {
  line-height: 1.35;
}

li {
  position: relative;
  padding-left: 0.9em;
}

li + li {
  margin-top: 0.45em;
}

li::before {
  position: absolute;
  top: 0.55em;
  left: 0;
  width: 0.28em;
  height: 0.28em;
  border-radius: 50%;
  background: currentcolor;
  content: '';
}
</style>

<script setup lang="ts">
/** Adds images to what is about to be asked. On a phone, it also offers the camera. */
import { tr } from '../../../shared/i18n';
import type { AiImagesToSend } from '../../ai-images';
import Icon from '../Icon.vue';
import Spinner from '../Spinner.vue';

const props = defineProps<{
  images: AiImagesToSend;
  disabled?: boolean;
  /** Its name is written next to the icon */
  named?: boolean;
}>();
const { full, preparing, add } = props.images;

function pick(event: Event): void {
  const input = event.target as HTMLInputElement;
  const files = [...(input.files ?? [])];
  input.value = '';
  void add(files);
}
</script>

<template>
  <label
    class="btn ghost"
    :class="{ icon: !named, off: full || disabled }"
    :title="tr('Add images')"
  >
    <Spinner v-if="preparing" :size="18" />
    <Icon v-else name="image" :size="19" /><template v-if="named">{{ tr('Add images') }}</template>
    <input
      type="file"
      class="sr-only"
      accept="image/*"
      multiple
      :disabled="full || disabled"
      :aria-label="tr('Add images')"
      @change="pick"
    />
  </label>
</template>

<style scoped>
label {
  position: relative;
  flex: none;
  cursor: pointer;
}

label:has(:focus-visible) {
  outline: 2px solid var(--text);
  outline-offset: -2px;
}

.off {
  opacity: 0.4;
  cursor: default;
}
</style>

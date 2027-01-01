<script setup lang="ts">
/** Images shown to the AI: about to leave (`remove` takes one out), or sent with a message */
import { tr } from '../../../shared/i18n';
import Icon from '../Icon.vue';

defineProps<{ images: readonly string[]; removable?: boolean }>();
defineEmits<{ remove: [at: number] }>();

/** A browser refuses to open a `data:` address on its own: it can be opened once the server has it */
const opens = (address: string): boolean => address.startsWith('/');
</script>

<template>
  <ul v-if="images.length" class="list-plain images">
    <li v-for="(address, at) in images" :key="at">
      <component
        :is="opens(address) ? 'a' : 'span'"
        v-bind="opens(address) ? { href: address, target: '_blank', rel: 'noopener' } : {}"
      >
        <img :src="address" :alt="tr('Image {number}', { number: at + 1 })" />
      </component>
      <button
        v-if="removable"
        type="button"
        :aria-label="tr('Remove image {number}', { number: at + 1 })"
        @click="$emit('remove', at)"
      >
        <Icon name="x" :size="14" />
      </button>
    </li>
  </ul>
</template>

<style scoped>
.images {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s2);
}

li {
  position: relative;
}

a,
span {
  display: block;
}

img {
  display: block;
  width: 72px;
  height: 72px;
  border-radius: var(--r);
  background: var(--sunken);
  box-shadow: 0 0 0 1px var(--line);
  object-fit: cover;
}

button {
  position: absolute;
  top: -7px;
  right: -7px;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 2px solid var(--bg);
  border-radius: 50%;
  background: var(--text);
  color: var(--bg);
  cursor: pointer;
}
</style>

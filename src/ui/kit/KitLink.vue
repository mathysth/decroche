<script setup lang="ts">
/** Une page du module, une page de Décroche, ou un site : celui-ci s'ouvre dans un nouvel onglet */
import { computed } from 'vue';

import { kitHost } from './host';

const props = defineProps<{ to: string | null | undefined }>();
const external = computed(() => /^https?:\/\//i.test(props.to ?? ''));
function open(): void {
  void kitHost()
    .call(
      external.value ? 'ui.open' : 'ui.go',
      external.value ? { url: props.to } : { to: props.to },
    )
    .catch(() => undefined);
}
</script>

<template>
  <a
    v-if="to"
    :href="external ? to : '#'"
    :rel="external ? 'noopener noreferrer' : undefined"
    @click.prevent.stop="open"
    ><slot
  /></a>
  <span v-else><slot /></span>
</template>

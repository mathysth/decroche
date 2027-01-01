<script setup lang="ts">
/** A piece of an HTML email, shown apart from the page: nothing runs in it, and its styles stay inside */
import { computed, ref } from 'vue';

const props = defineProps<{ html: string; title: string }>();
const frame = ref<HTMLIFrameElement | null>(null);
const height = ref(0);
const page = computed(
  () =>
    `<!doctype html><meta charset="utf-8"><body style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1f2328;overflow-wrap:anywhere">${props.html}</body>`,
);
/** Images arrive after the text: `load` waits for all of them */
const measure = () => (height.value = frame.value?.contentDocument?.body.scrollHeight ?? 0);
</script>

<template>
  <iframe
    ref="frame"
    class="email-html"
    sandbox="allow-same-origin"
    :srcdoc="page"
    :title="title"
    :style="{ height: `${height}px` }"
    @load="measure"
  ></iframe>
</template>

<style scoped>
.email-html {
  display: block;
  width: 100%;
  border: 0;
}
</style>

<script setup lang="ts">
/** The file the AI is writing, as it comes */
import { computed, defineAsyncComponent } from 'vue';

import { Spinner } from '../../../../sdk/components';
import { tr } from '../../../../sdk/ui';

import type { Editor } from './editor';

const CodeEditor = defineAsyncComponent(() => import('./CodeEditor.vue'));

const props = defineProps<{ editor: Editor }>();
const { files, live } = props.editor;

const file = computed(() => live.value?.file ?? null);
const text = computed(() => (file.value ? (files.value[file.value.path] ?? '') : ''));
const lines = computed(() => text.value.split('\n').length);
</script>

<template>
  <figure v-if="file" class="live-code">
    <figcaption class="small">
      <Spinner :size="14" />
      <span class="ellipsis">{{ file.path }}</span>
      <span class="muted num">{{ tr('{count} lignes', { count: lines }) }}</span>
    </figcaption>
    <!-- Read out letter by letter, it would drown everything else -->
    <CodeEditor
      aria-hidden="true"
      :path="file.path"
      :model-value="text"
      readonly
      :jump="null"
      :follow="file.at"
    />
  </figure>
</template>

<style scoped>
.live-code {
  display: flex;
  flex: 1;
  flex-direction: column;
  width: 100%;
  min-width: 0;
  min-height: 0;
  margin: 0;
  overflow: hidden;
}

figcaption {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  padding: 8px var(--s3);
  border-bottom: 1px solid var(--line);
}

figcaption .ellipsis {
  flex: 1;
}
</style>

<script setup lang="ts">
/** Lecture d'un texte mis en forme : titres, listes, gras et italique, sans jamais passer par du HTML */
import { computed, h, type FunctionalComponent } from 'vue';

import { parseRichText, type RichSpan } from '../../../shared/rich-text';

const props = defineProps<{ value: string }>();
const blocks = computed(() => parseRichText(props.value));

const Spans: FunctionalComponent<{ spans: RichSpan[] }> = ({ spans }) =>
  spans.map(({ text, bold, italic }) => {
    const inner = italic ? h('em', text) : text;
    return bold ? h('strong', [inner]) : inner;
  });
Spans.props = ['spans'];
</script>

<template>
  <div class="rich-text">
    <template v-for="(block, index) in blocks" :key="index">
      <component :is="`h${block.level + 2}`" v-if="block.type === 'heading'"
        ><Spans :spans="block.spans"
      /></component>
      <ul v-else-if="block.type === 'bullets'">
        <li v-for="(item, i) in block.items" :key="i"><Spans :spans="item" /></li>
      </ul>
      <ol v-else-if="block.type === 'numbers'" :start="block.start">
        <li v-for="(item, i) in block.items" :key="i"><Spans :spans="item" /></li>
      </ol>
      <p v-else><Spans :spans="block.spans" /></p>
    </template>
  </div>
</template>

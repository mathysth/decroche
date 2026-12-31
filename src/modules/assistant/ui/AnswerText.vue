<script setup lang="ts">
/** Une réponse mise en forme : textes, listes, tableaux, et chaque client cité s'ouvre d'un clic. Jamais de HTML. */
import { computed, h, type FunctionalComponent } from 'vue';
import { RouterLink } from 'vue-router';

import type { RichSpan } from '../../../sdk/ui';

import { parseAnswer, piecesOf } from '../shared/answer';
import { withoutHalfRef } from '../shared/assistant';

const props = defineProps<{ value: string; writing?: boolean }>();
const blocks = computed(() =>
  parseAnswer(props.writing ? withoutHalfRef(props.value) : props.value),
);

const Spans: FunctionalComponent<{ spans: RichSpan[] }> = ({ spans }) =>
  spans.map(({ text, bold, italic }) => {
    const pieces = piecesOf(text).map((piece) =>
      piece.clientId
        ? h(RouterLink, { to: `/clients/${piece.clientId}`, class: 'link' }, () => piece.text)
        : piece.text,
    );
    const inner = italic ? [h('em', pieces)] : pieces;
    return bold ? h('strong', inner) : inner;
  });
Spans.props = ['spans'];
</script>

<template>
  <div class="rich-text answer">
    <template v-for="(block, index) in blocks" :key="index">
      <div v-if="block.type === 'table'" class="tbl-wrap">
        <table class="tbl">
          <thead>
            <tr>
              <th v-for="(cell, i) in block.head" :key="i" scope="col"><Spans :spans="cell" /></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, r) in block.rows" :key="r">
              <td v-for="(cell, i) in row" :key="i"><Spans :spans="cell" /></td>
            </tr>
          </tbody>
        </table>
      </div>
      <component :is="`h${block.level + 2}`" v-else-if="block.type === 'heading'"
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

<style scoped>
.answer {
  overflow-wrap: anywhere;
}

.tbl-wrap {
  margin: var(--s3) 0;
  overflow-x: auto;
}

.tbl {
  min-width: 100%;
  overflow-wrap: normal;
}

.tbl td {
  padding-block: 10px;
}
</style>

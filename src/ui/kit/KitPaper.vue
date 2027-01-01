<script setup lang="ts">
/** A document in A4 pages: read on screen, then printed alone, without the page around it */
import { nextTick, ref } from 'vue';

const props = defineProps<{ title: string }>();
const printing = ref(false);
async function print(): Promise<void> {
  const before = document.title;
  printing.value = true;
  await nextTick();
  // The name suggested for the PDF
  document.title = props.title;
  window.print();
  document.title = before;
  printing.value = false;
}
defineExpose({ print });
</script>

<template>
  <article class="kit-sheet"><slot></slot></article>
  <Teleport to="body">
    <!--
      A table: its top and bottom edges repeat on each page, without the site address that the browser adds in a margin
    -->
    <table v-if="printing" class="kit-paper">
      <thead>
        <tr>
          <td></td>
        </tr>
      </thead>
      <tfoot>
        <tr>
          <td></td>
        </tr>
      </tfoot>
      <tbody>
        <tr>
          <td><slot></slot></td>
        </tr>
      </tbody>
    </table>
  </Teleport>
</template>

<style scoped>
.kit-sheet {
  width: 100%;
  max-width: 210mm;
  padding: clamp(20px, 6vw, 16mm);
  border: 1px solid var(--line);
  border-radius: var(--r);
  background: var(--bg);
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.kit-paper {
  display: none;
}
</style>

<style>
@media print {
  body:has(> .kit-paper) > :not(.kit-paper) {
    display: none !important;
  }

  .kit-paper {
    page: paper;
    display: table !important;
    width: 100%;
    border-spacing: 0;
    font-size: 10.5pt;
    line-height: 1.5;
    overflow-wrap: anywhere;
    print-color-adjust: exact;
  }

  .kit-paper > thead > tr > td,
  .kit-paper > tfoot > tr > td {
    height: 16mm;
  }

  .kit-paper > tbody > tr > td {
    padding: 0 16mm;
  }

  .kit-paper :is(h1, h2, h3, h4, h5) {
    break-after: avoid;
  }

  .kit-paper .keep {
    break-inside: avoid;
  }

  @page paper {
    size: A4;
    margin: 0;
  }
}
</style>

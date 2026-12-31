<script setup lang="ts">
/** Un fichier Excel à lire : ses feuilles en onglets, ses liens s'ouvrent à côté */
import { computed, onMounted, ref, shallowRef } from 'vue';

import { currentLocale, tr } from '../../../shared/i18n';
import LoadState from '../../settings/shared/LoadState.vue';
import { readWorkbook, type Sheet } from './workbook';

const props = defineProps<{ bytes: Uint8Array }>();

const sheets = shallowRef<Sheet[] | null>(null);
const failed = ref(false);
const chosen = ref(0);
const sheet = computed(() => sheets.value?.[chosen.value]);
const columns = computed(() =>
  Math.max(0, ...(sheet.value?.rows.map((cells) => cells.length) ?? [])),
);

onMounted(async () => {
  try {
    sheets.value = await readWorkbook(props.bytes, currentLocale());
  } catch {
    failed.value = true;
  }
});
</script>

<template>
  <p v-if="failed" role="alert">
    {{ tr('Ce fichier ne s’affiche pas ici : enregistre-le pour l’ouvrir.') }}
  </p>
  <LoadState v-else-if="!sheets" :ready="false" :error="null" />
  <div v-else class="book">
    <div v-if="sheets.length > 1" class="chips" role="group" :aria-label="tr('Feuilles')">
      <button
        v-for="({ name }, index) in sheets"
        :key="index"
        type="button"
        class="chip"
        :aria-pressed="index === chosen"
        @click="chosen = index"
      >
        {{ name }}
      </button>
    </div>
    <p v-if="!sheet?.rows.length" class="muted">{{ tr('Cette feuille est vide.') }}</p>
    <div v-else class="paper" tabindex="0" role="region" :aria-label="sheet.name">
      <table>
        <tbody>
          <tr v-for="(cells, row) in sheet.rows" :key="row">
            <td
              v-for="column in cells.length || 1"
              :key="column"
              :colspan="column === (cells.length || 1) ? columns - column + 1 : undefined"
              :class="{ bold: cells[column - 1]?.bold, number: cells[column - 1]?.number }"
            >
              <a
                v-if="cells[column - 1]?.url"
                :href="cells[column - 1]!.url!"
                target="_blank"
                rel="noopener noreferrer"
                >{{ cells[column - 1]!.text }}</a
              >
              <template v-else>{{ cells[column - 1]?.text }}</template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="sheet?.cut" class="muted small">
      {{ tr('Seul le début est montré : enregistre le fichier pour tout voir.') }}
    </p>
  </div>
</template>

<style scoped>
.book {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  align-self: start;
  width: 100%;
}

.paper {
  overflow-x: auto;
  border-radius: var(--r);
  background: var(--surface);
}

table {
  min-width: 100%;
  border-collapse: collapse;
  font-size: var(--fs-14);
}

/* Comme dans Excel, le dernier texte d'une ligne déborde sur les cases vides qui le suivent */
td:not([colspan]) {
  max-width: 420px;
}

td {
  padding: 10px 14px;
  border-bottom: 1px solid var(--line-soft);
  line-height: 1.4;
  vertical-align: top;
  white-space: pre-line;
  overflow-wrap: break-word;
}

tr:last-child td {
  border-bottom: 0;
}

.bold {
  font-weight: 600;
}

.number {
  text-align: right;
}

a {
  text-decoration: underline;
  text-underline-offset: 3px;
}
</style>

<script setup lang="ts">
/**
 * Un tableur : on tape, on se déplace aux flèches, on copie depuis et vers Excel, on annule avec ⌘Z. La valeur gardée ne
 * contient que ce qui est tapé ; les résultats se recalculent.
 */
import { computed, nextTick, ref } from 'vue';

import { currentLocale, tr } from '../../../shared/i18n';
import Icon from '../../components/Icon.vue';
import UiSelect from '../../components/ui/UiSelect.vue';
import { date, money, number, percent } from '../functions';
import {
  address,
  calculator,
  columnName,
  parseAddress,
  shiftFormula,
  type Cell,
  type Cells,
} from './formula';

export interface SheetValue {
  cells?: Cells;
  widths?: Record<string, number>;
}
const props = withDefaults(
  defineProps<{
    modelValue: SheetValue | null | undefined;
    rows?: number;
    columns?: number;
    readonly?: boolean;
  }>(),
  { rows: 40, columns: 12 },
);
const emit = defineEmits<{ 'update:modelValue': [value: SheetValue] }>();

const cells = computed<Cells>(() => props.modelValue?.cells ?? {});
const widths = computed(() => props.modelValue?.widths ?? {});
const decimals = currentLocale() === 'fr';
const read = computed(() => calculator(cells.value, decimals));

/* ---- La grille grandit avec ce qu'on y met -------------------------------------------------------------------------- */
const extra = ref(0);
const used = computed(() => {
  let [columns, rows] = [0, 0];
  for (const name of Object.keys(cells.value)) {
    const found = parseAddress(name);
    if (!found) continue;
    columns = Math.max(columns, found.column + 1);
    rows = Math.max(rows, found.row + 1);
  }
  return { columns, rows };
});
const height = computed(() => Math.max(props.rows, used.value.rows + 5) + extra.value);
const width = computed(() => Math.min(104, Math.max(props.columns, used.value.columns + 1)));

/* ---- Annuler ---------------------------------------------------------------------------------------------------------- */
const undone: SheetValue[] = [];
const past: SheetValue[] = [];
/** Chaque écriture rend un nouvel objet : l'ancien reste intact, et sert à revenir en arrière */
function write(next: Partial<SheetValue>): void {
  past.push(props.modelValue ?? {});
  if (past.length > 100) past.shift();
  undone.length = 0;
  emit('update:modelValue', { ...props.modelValue, cells: cells.value, ...next });
}
function travel(from: SheetValue[], to: SheetValue[]): void {
  const value = from.pop();
  if (!value) return;
  to.push(props.modelValue ?? {});
  emit('update:modelValue', value);
}
function writeCells(changes: Record<string, Cell | null>): void {
  const next = { ...cells.value };
  for (const [name, cell] of Object.entries(changes)) {
    if (!cell || (cell.v === '' && !cell.bold && !cell.format)) delete next[name];
    else next[name] = cell;
  }
  write({ cells: next });
}

/* ---- Choisir ------------------------------------------------------------------------------------------------------------ */
const from = ref({ column: 0, row: 0 });
const to = ref({ column: 0, row: 0 });
const area = computed(() => ({
  left: Math.min(from.value.column, to.value.column),
  right: Math.max(from.value.column, to.value.column),
  top: Math.min(from.value.row, to.value.row),
  bottom: Math.max(from.value.row, to.value.row),
}));
const active = computed(() => address(from.value.column, from.value.row));
const several = computed(
  () => area.value.left !== area.value.right || area.value.top !== area.value.bottom,
);
const inArea = (column: number, row: number) =>
  column >= area.value.left &&
  column <= area.value.right &&
  row >= area.value.top &&
  row <= area.value.bottom;
function eachChosen(): string[] {
  const names: string[] = [];
  for (let row = area.value.top; row <= area.value.bottom; row += 1)
    for (let column = area.value.left; column <= area.value.right; column += 1)
      names.push(address(column, row));
  return names;
}

const root = ref<HTMLElement | null>(null);
function select(column: number, row: number, extend = false): void {
  const target = {
    column: Math.min(Math.max(column, 0), width.value - 1),
    row: Math.min(Math.max(row, 0), height.value - 1),
  };
  to.value = target;
  if (!extend) from.value = target;
  void nextTick(() =>
    root.value
      ?.querySelector(`[data-cell="${address(target.column, target.row)}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
  );
}
let dragging = false;
function press(event: PointerEvent, column: number, row: number): void {
  if (event.button !== 0) return;
  // En pleine formule, un clic sur une cellule écrit son adresse
  if (editing.value && /^=(?:.*[-+*/^&=<>(;:,])?$/.test(draft.value) && active.value) {
    event.preventDefault();
    draft.value += address(column, row);
    return;
  }
  finish();
  dragging = event.pointerType === 'mouse';
  select(column, row, event.shiftKey);
  grid.value?.focus({ preventScroll: true });
  if (dragging) window.addEventListener('pointerup', () => (dragging = false), { once: true });
}
const drag = (column: number, row: number) => {
  if (dragging) to.value = { column, row };
};

/* ---- Écrire ------------------------------------------------------------------------------------------------------------- */
const grid = ref<HTMLElement | null>(null);
const editing = ref(false);
const draft = ref('');
const rawOf = (name: string): string => {
  const value = cells.value[name]?.v ?? '';
  return typeof value === 'number' && decimals ? String(value).replace('.', ',') : String(value);
};
function edit(start?: string): void {
  if (props.readonly || editing.value) return;
  to.value = from.value;
  draft.value = start ?? rawOf(active.value);
  editing.value = true;
  void nextTick(() => {
    const input = root.value?.querySelector<HTMLInputElement>('.cell-input');
    input?.focus();
    input?.setSelectionRange(draft.value.length, draft.value.length);
  });
}
function finish(): void {
  if (!editing.value) return;
  editing.value = false;
  save(active.value, draft.value);
}
function save(name: string, text: string): void {
  if (text === rawOf(name)) return;
  writeCells({ [name]: { ...cells.value[name], v: text } });
}
function cancel(): void {
  editing.value = false;
  grid.value?.focus({ preventScroll: true });
}
function leaveTo(columns: number, rows: number): void {
  finish();
  select(from.value.column + columns, from.value.row + rows);
  grid.value?.focus({ preventScroll: true });
}

const MOVES: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
function onKey(event: KeyboardEvent): void {
  if (editing.value) return;
  const { key, shiftKey } = event;
  const command = event.metaKey || event.ctrlKey;
  const move = MOVES[key];
  let handled = true;
  if (command && key.toLowerCase() === 'z')
    if (shiftKey) travel(undone, past);
    else travel(past, undone);
  else if (command && key.toLowerCase() === 'y') travel(undone, past);
  else if (command && key.toLowerCase() === 'b') toggleBold();
  else if (command && key.toLowerCase() === 'a') {
    from.value = { column: 0, row: 0 };
    to.value = {
      column: Math.max(used.value.columns - 1, 0),
      row: Math.max(used.value.rows - 1, 0),
    };
  } else if (move) {
    const base = shiftKey ? to.value : from.value;
    const far = command ? 1000 : 1;
    select(base.column + move[0] * far, base.row + move[1] * far, shiftKey);
  } else if (command) handled = false;
  else if (key === 'Tab') select(from.value.column + (shiftKey ? -1 : 1), from.value.row);
  else if (key === 'Enter' || key === 'F2') edit();
  else if (key === 'Home') select(0, from.value.row, shiftKey);
  else if (key === 'Delete' || key === 'Backspace') erase();
  else if (key.length === 1 && !event.altKey) edit(key);
  else handled = false;
  if (handled) event.preventDefault();
}
function erase(): void {
  if (props.readonly) return;
  writeCells(
    Object.fromEntries(
      eachChosen()
        .filter((name) => cells.value[name])
        .map((name) => [name, { ...cells.value[name]!, v: '' }]),
    ),
  );
}

/* ---- Copier, coller ------------------------------------------------------------------------------------------------------ */
/** Ce qui a été copié d'ici : les formules se collent décalées, un autre logiciel reçoit les résultats */
let copied: { text: string; from: { column: number; row: number }; cells: Cells } | null = null;
function onCopy(event: ClipboardEvent, cut = false): void {
  if (editing.value) return;
  event.preventDefault();
  const lines: string[] = [];
  const kept: Cells = {};
  for (let row = area.value.top; row <= area.value.bottom; row += 1) {
    const line: string[] = [];
    for (let column = area.value.left; column <= area.value.right; column += 1) {
      const name = address(column, row);
      if (cells.value[name]) kept[name] = cells.value[name];
      line.push(textOf(name).replace(/[\t\n]/g, ' '));
    }
    lines.push(line.join('\t'));
  }
  const text = lines.join('\n');
  event.clipboardData?.setData('text/plain', text);
  copied = { text, from: { column: area.value.left, row: area.value.top }, cells: kept };
  if (cut) erase();
}
function onPaste(event: ClipboardEvent): void {
  if (editing.value || props.readonly) return;
  event.preventDefault();
  const text = (event.clipboardData?.getData('text/plain') ?? '').replace(/\r\n?/g, '\n');
  if (!text) return;
  const lines = text
    .replace(/\n$/, '')
    .split('\n')
    .map((line) => line.split('\t'));
  const own = copied && copied.text === text ? copied : null;
  const [left, top] = [area.value.left, area.value.top];
  const changes: Record<string, Cell | null> = {};
  // Une seule cellule copiée remplit tout ce qui est choisi
  const single = lines.length === 1 && lines[0]!.length === 1;
  const place = (column: number, row: number, line: number, at: number) => {
    const name = address(column, row);
    if (!own) {
      changes[name] = { ...cells.value[name], v: lines[line]![at]!.trim() };
      return;
    }
    const source = { column: own.from.column + at, row: own.from.row + line };
    const cell = own.cells[address(source.column, source.row)];
    changes[name] = cell
      ? {
          ...cell,
          v:
            typeof cell.v === 'string' && cell.v.startsWith('=')
              ? shiftFormula(cell.v, column - source.column, row - source.row)
              : cell.v,
        }
      : null;
  };
  if (single)
    for (let row = top; row <= area.value.bottom; row += 1)
      for (let column = left; column <= area.value.right; column += 1) place(column, row, 0, 0);
  else {
    lines.forEach((line, row) =>
      line.forEach((_, column) => place(left + column, top + row, row, column)),
    );
    to.value = {
      column: left + Math.max(...lines.map((line) => line.length)) - 1,
      row: top + lines.length - 1,
    };
    from.value = { column: left, row: top };
  }
  writeCells(changes);
}

/* ---- Présenter ------------------------------------------------------------------------------------------------------------ */
function textOf(name: string): string {
  const { value, error, format: typed } = read.value(name);
  if (error) return error;
  const format = cells.value[name]?.format ?? typed;
  if (value === null) return '';
  if (typeof value === 'boolean') return value ? tr('VRAI') : tr('FAUX');
  if (typeof value === 'string') return format === 'date' ? date(value) : value;
  switch (format) {
    case 'money':
      return money(Math.round(value * 100));
    case 'percent':
      return percent(value * 100);
    case 'number':
      return number(value, 2);
    default:
      return number(Number(value.toPrecision(12)), undefined).replace(/^-0$/, '0');
  }
}
const isNumber = (name: string) => typeof read.value(name).value === 'number';
const failed = (name: string) => read.value(name).error !== null;

const FORMATS = [
  { value: 'auto', label: tr('Automatique') },
  { value: 'number', label: tr('Nombre') },
  { value: 'money', label: tr('Montant') },
  { value: 'percent', label: tr('Pourcentage') },
  { value: 'date', label: tr('Date') },
];
const format = computed(() => cells.value[active.value]?.format ?? 'auto');
const bold = computed(() => !!cells.value[active.value]?.bold);
function dress(change: Partial<Cell>): void {
  writeCells(
    Object.fromEntries(
      eachChosen().map((name) => {
        const next: Cell = { v: '', ...cells.value[name], ...change };
        if (!next.bold) delete next.bold;
        if (!next.format) delete next.format;
        return [name, next];
      }),
    ),
  );
}
const toggleBold = () => {
  if (!props.readonly) dress({ bold: !bold.value });
};
/** Ce que valent les cellules choisies, comme au bas d'Excel */
const summary = computed(() => {
  if (!several.value) return '';
  const values = eachChosen().flatMap((name) => {
    const { value } = read.value(name);
    return typeof value === 'number' ? [value] : [];
  });
  if (values.length < 2) return '';
  const total = values.reduce((sum, value) => sum + value, 0);
  return tr('Somme {sum}, moyenne {average}', {
    sum: number(total),
    average: number(total / values.length),
  });
});

/** Une colonne s'élargit par le bord droit de son titre */
function resize(event: PointerEvent, column: number): void {
  event.preventDefault();
  const name = columnName(column);
  const start = widths.value[name] ?? 104;
  const target = event.target as HTMLElement;
  target.setPointerCapture(event.pointerId);
  const wide = (move: PointerEvent) =>
    Math.min(600, Math.max(44, Math.round(start + move.clientX - event.clientX)));
  const show = (move: PointerEvent) => (live.value = { name, width: wide(move) });
  target.addEventListener('pointermove', show);
  target.addEventListener(
    'pointerup',
    (end) => {
      target.removeEventListener('pointermove', show);
      live.value = null;
      write({ widths: { ...widths.value, [name]: wide(end) } });
    },
    { once: true },
  );
}
const live = ref<{ name: string; width: number } | null>(null);
const widthOf = (column: number) => {
  const name = columnName(column);
  return live.value?.name === name ? live.value.width : (widths.value[name] ?? 104);
};
</script>

<template>
  <div ref="root" class="kit-sheet">
    <div class="bar">
      <span class="where num">{{ active }}</span>
      <input
        class="formula"
        :value="editing ? draft : rawOf(active)"
        :readonly="readonly"
        :aria-label="tr('Contenu de {cell}', { cell: active })"
        :placeholder="tr('Un nombre, un texte, ou =SOMME(A1:A9)')"
        @input="draft = ($event.target as HTMLInputElement).value"
        @focus="
          draft = rawOf(active);
          editing = !readonly;
        "
        @blur="finish"
        @keydown.enter.prevent="leaveTo(0, 1)"
        @keydown.esc.stop="cancel"
      />
      <template v-if="!readonly">
        <button
          type="button"
          class="btn ghost icon sm"
          :aria-pressed="bold"
          :aria-label="tr('Gras')"
          @click="toggleBold"
        >
          <Icon name="bold" :size="17" />
        </button>
        <UiSelect
          :model-value="format"
          :options="FORMATS"
          size="sm"
          :aria-label="tr('Format')"
          @update:model-value="
            dress({ format: $event === 'auto' ? undefined : ($event as Cell['format']) })
          "
        />
      </template>
    </div>
    <div
      ref="grid"
      class="grid"
      tabindex="0"
      role="grid"
      :aria-label="tr('Feuille de calcul')"
      :aria-activedescendant="`sheet-${active}`"
      @keydown="onKey"
      @copy="onCopy"
      @cut="onCopy($event, !readonly)"
      @paste="onPaste"
    >
      <table>
        <colgroup>
          <col style="width: 44px" />
          <col
            v-for="column in width"
            :key="column"
            :style="{ width: `${widthOf(column - 1)}px` }"
          />
        </colgroup>
        <thead>
          <tr>
            <th></th>
            <th
              v-for="column in width"
              :key="column"
              scope="col"
              :class="{ on: column - 1 >= area.left && column - 1 <= area.right }"
            >
              {{ columnName(column - 1)
              }}<span
                v-if="!readonly"
                class="edge"
                @pointerdown="resize($event, column - 1)"
              ></span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in height" :key="row">
            <th scope="row" :class="{ on: row - 1 >= area.top && row - 1 <= area.bottom }">
              {{ row }}
            </th>
            <td
              v-for="column in width"
              :id="`sheet-${address(column - 1, row - 1)}`"
              :key="column"
              :data-cell="address(column - 1, row - 1)"
              role="gridcell"
              :class="{
                chosen: several && inArea(column - 1, row - 1),
                active: address(column - 1, row - 1) === active,
                number: isNumber(address(column - 1, row - 1)),
                bold: cells[address(column - 1, row - 1)]?.bold,
                failed: failed(address(column - 1, row - 1)),
              }"
              @pointerdown="press($event, column - 1, row - 1)"
              @pointerenter="drag(column - 1, row - 1)"
              @dblclick="edit()"
            >
              <input
                v-if="editing && address(column - 1, row - 1) === active"
                v-model="draft"
                class="cell-input"
                :aria-label="active"
                @pointerdown.stop
                @blur="finish"
                @keydown.enter.stop.prevent="leaveTo(0, $event.shiftKey ? -1 : 1)"
                @keydown.tab.stop.prevent="leaveTo($event.shiftKey ? -1 : 1, 0)"
                @keydown.esc.stop.prevent="cancel"
              />
              <template v-else>{{ textOf(address(column - 1, row - 1)) }}</template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="under muted small">
      <button v-if="!readonly" type="button" class="link" @click="extra += 20">
        {{ tr('Ajouter 20 lignes') }}
      </button>
      <span role="status" class="num">{{ summary }}</span>
    </div>
  </div>
</template>

<style scoped>
.kit-sheet {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s2);
}

.bar {
  display: flex;
  align-items: center;
  gap: var(--s2);
}

.where {
  min-width: 44px;
  color: var(--muted);
  font-size: var(--fs-14);
  text-align: center;
}

.formula {
  flex: 1;
  min-width: 0;
}

.bar :deep(.ui-select) {
  flex: none;
  width: 150px;
}

.btn[aria-pressed='true'] {
  background: var(--raised);
  color: var(--text);
}

.grid {
  max-height: max(320px, calc(100vh - 280px));
  border: 1px solid var(--line);
  border-radius: var(--r);
  overflow: auto;
  outline: none;
  scrollbar-width: thin;
}

table {
  border-collapse: separate;
  border-spacing: 0;
  font-size: var(--fs-14);
  font-variant-numeric: tabular-nums;
  table-layout: fixed;
  width: 0;
}

th {
  position: sticky;
  z-index: 1;
  padding: 0;
  border-right: 1px solid var(--line-soft);
  border-bottom: 1px solid var(--line-soft);
  background: var(--sunken);
  color: var(--muted);
  font-size: var(--fs-12);
  font-weight: 450;
  user-select: none;
}

thead th {
  top: 0;
  height: 28px;
}

tbody th {
  left: 0;
}

thead th:first-child {
  z-index: 2;
  left: 0;
}

th.on {
  background: var(--raised);
  color: var(--text);
}

.edge {
  position: absolute;
  top: 0;
  right: -4px;
  width: 8px;
  height: 100%;
  cursor: col-resize;
  touch-action: none;
}

td {
  height: 30px;
  padding: 0 8px;
  overflow: hidden;
  border-right: 1px solid var(--line-soft);
  border-bottom: 1px solid var(--line-soft);
  scroll-margin: 30px 8px 8px 48px;
  text-overflow: ellipsis;
  white-space: nowrap;
  user-select: none;
  cursor: cell;
}

td.number {
  text-align: right;
}

td.bold {
  font-weight: 650;
}

td.failed {
  color: var(--danger);
}

td.chosen {
  background: var(--sent);
}

td.active {
  background: var(--surface);
  box-shadow: inset 0 0 0 2px var(--text);
}

.cell-input {
  width: calc(100% + 16px);
  min-height: 0;
  height: 29px;
  margin: 0 -8px;
  padding: 0 8px;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  font: inherit;
}

.under {
  display: flex;
  justify-content: space-between;
  gap: var(--s4);
  min-height: 21px;
}
</style>

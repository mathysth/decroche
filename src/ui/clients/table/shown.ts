/** Les colonnes affichées dans le tableau. Le choix est gardé sur cet appareil. */
import { computed, ref, watch } from 'vue';

import { hasScores, moduleColumns } from '../../modules/registry';
import { products } from '../../products';
import { isAdmin } from '../../session';
import { wanted } from '../list';
import {
  allColumns,
  askedColumns,
  choose,
  isShown,
  readChoices,
  shownColumns,
  type Column,
} from './columns';

const KEY = 'decroche.clientsColumns';
const choices = ref(readChoices(localStorage.getItem(KEY)));
watch(choices, (value) => localStorage.setItem(KEY, JSON.stringify(value)));
export const hasChoices = computed(() => Object.keys(choices.value).length > 0);
export function forgetChoices(): void {
  choices.value = {};
}

export const catalogue = computed(() =>
  allColumns(products.value, isAdmin.value, moduleColumns.value, hasScores.value),
);
/** En un seul texte : tant qu'il ne change pas, taper dans la recherche ne redessine pas toutes les lignes */
const askedText = computed(() => askedColumns(wanted.value, products.value).join(' '));
const asked = computed(() => askedText.value.split(' '));

export const columns = computed(() => shownColumns(catalogue.value, choices.value, asked.value));
export const isColumnShown = (column: Column) => isShown(column, choices.value, asked.value);
export function showColumn(column: Column, shown: boolean): void {
  choices.value = choose(column, shown, choices.value, asked.value);
}

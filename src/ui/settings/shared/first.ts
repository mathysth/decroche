/** The first rows of a long list; the rest comes after a click on “Show all” */
import { computed, ref } from 'vue';

export function useFirst<T>(list: () => readonly T[], count: number) {
  const all = ref(false);
  const shown = computed(() => (all.value ? list() : list().slice(0, count)));
  const more = computed(() => list().length > shown.value.length);
  return { shown, more, all };
}

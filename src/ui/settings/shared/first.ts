/** Les premières lignes d'une longue liste ; le reste vient après un clic sur « Tout afficher » */
import { computed, ref } from 'vue';

export function useFirst<T>(list: () => readonly T[], count: number) {
  const all = ref(false);
  const shown = computed(() => (all.value ? list() : list().slice(0, count)));
  const more = computed(() => list().length > shown.value.length);
  return { shown, more, all };
}

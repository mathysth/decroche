/**
 * Ce qu'on n'a pas fini : un appel à noter, un message, une note, une série d'appels. Gardé dans ce navigateur pour
 * ce compte, jusqu'à la déconnexion : fermer l'onglet par erreur ne fait rien perdre. Deux onglets voient la même chose.
 */
import { ref, watch, type Ref } from 'vue';

import { KEPT_PREFIX, me } from './session';

function parse(text: string | null): unknown {
  try {
    return JSON.parse(text ?? 'null');
  } catch {
    return null;
  }
}

/**
 * `read` reçoit ce qui était gardé, d'une version d'avant peut-être : il n'en reprend que ce qui a encore un sens. Il ne sert
 * qu'à l'ouverture : ce qu'un autre onglet vient d'écrire est en cours, on le prend tel quel.
 */
export function kept<T>(name: string, read: (value: unknown) => T): Ref<T> {
  const value = ref(read(null)) as Ref<T>;
  let key = '';
  /** Vient d'un autre onglet : le réécrire effacerait ce qu'on y tape pendant ce temps */
  let received: string | null = null;
  watch(
    () => me.value?.id,
    (id) => {
      key = id ? `${KEPT_PREFIX}${id}.${name}` : '';
      value.value = read(key ? parse(localStorage.getItem(key)) : null);
    },
    { immediate: true, flush: 'sync' },
  );
  watch(
    value,
    (next) => {
      const text = JSON.stringify(next);
      const echo = text === received;
      received = null;
      if (!key || echo) return;
      try {
        localStorage.setItem(key, text);
      } catch {
        // Navigateur sans stockage : il reste l'onglet ouvert
      }
    },
    { deep: true },
  );
  // Hors du navigateur (les tests), il n'y a pas d'autre onglet
  globalThis.window?.addEventListener('storage', (event) => {
    if (event.key !== key || event.newValue === null) return;
    received = event.newValue;
    value.value = parse(event.newValue) as T;
  });
  return value;
}

/** Un texte commencé par client ; une fois vidé, il n'existe plus */
export const keptTexts = (name: string): Ref<Record<string, string>> =>
  kept(name, (value) =>
    Object.fromEntries(
      Object.entries((value ?? {}) as Record<string, unknown>).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string' && !!entry[1].trim(),
      ),
    ),
  );

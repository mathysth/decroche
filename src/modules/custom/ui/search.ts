/** Dans ⌘K : les entrées dont le nom ou un texte correspond. Les lignes arrivent quand le serveur a répondu. */
import { ref } from 'vue';

import { api, type Command, tr } from '../../../sdk/ui';

import type { FoundEntry } from '../shared/entries';
import { API, customModule, customModules, iconOf, pageOf } from './modules';

const found = ref<{ text: string; entries: FoundEntry[] }>({ text: '', entries: [] });
let asked = '';
let timer = 0;

function look(text: string): void {
  if (text === asked) return;
  asked = text;
  window.clearTimeout(timer);
  if (text.length < 2) return;
  timer = window.setTimeout(async () => {
    const entries = await api
      .get<FoundEntry[]>(`${API}/search?q=${encodeURIComponent(text)}`)
      .catch(() => []);
    // On a continué à taper : ces lignes ne répondent plus à rien
    if (text === asked) found.value = { text, entries };
  }, 160);
}

export function commands(typed: string): { title: string; entries: Command[] } {
  const text = typed.trim();
  if (customModules.value.length) look(text);
  const entries = found.value.text === text ? found.value.entries : [];
  return {
    title: tr('Dans tes modules'),
    entries: entries.flatMap(({ id, module, title }) => {
      const from = customModule(module);
      return from
        ? [
            {
              key: `custom-${id}`,
              label: `${title} · ${from.name}`,
              icon: iconOf(from.icon),
              to: `${pageOf(module)}/${id}`,
            },
          ]
        : [];
    }),
  };
}

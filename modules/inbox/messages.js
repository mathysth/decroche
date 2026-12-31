/** Les messages d'un dossier, par pages de quarante, relus toutes les minutes tant qu'on les regarde */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { core } from 'decroche';

import { threadsOf } from './threads.js';

const EVERY = 60_000;

/** `folder` : « inbox », « sent », ou null quand on regarde autre chose, que `readOther` relit */
export function useMessages(boxId, folder, readOther) {
  const typed = ref('');
  const search = ref('');
  const unreadOnly = ref(false);
  /** Envoyés : tous, ouverts, pas encore ouverts */
  const opened = ref('');

  const lines = ref([]);
  const unread = ref(0);
  const more = ref(false);
  const loading = ref(false);
  const error = ref('');
  /** Une réponse partie avant un changement de recherche arrive trop tard */
  let turn = 0;

  /** `next` : les plus anciens, à la suite. `quiet` : relu tout seul, sans rien montrer si la connexion manque. */
  async function read({ next = false, quiet = false } = {}) {
    if (!boxId.value || !folder.value) return;
    const mine = ++turn;
    const inbox = folder.value === 'inbox';
    const last = lines.value.at(-1)?.uid;
    if (!quiet) loading.value = true;
    try {
      const page = await core.mail.list({
        boxId: boxId.value,
        folder: folder.value,
        search: search.value,
        unread: inbox && unreadOnly.value,
        opened: (!inbox && opened.value) || null,
        before: (next && last) || null,
      });
      if (mine !== turn) return;
      const oldest = page.lines.at(-1)?.uid ?? 0;
      // Relu : le début change, la suite déjà chargée reste
      const keeps = quiet && page.more && last && last < oldest;
      if (next) lines.value = [...lines.value, ...page.lines];
      else if (keeps)
        lines.value = [...page.lines, ...lines.value.filter(({ uid }) => uid < oldest)];
      else lines.value = page.lines;
      if (!keeps) more.value = page.more;
      if (inbox) unread.value = page.unread;
      error.value = '';
    } catch (failure) {
      if (mine === turn && !quiet) error.value = failure.message;
    } finally {
      if (mine === turn) loading.value = false;
    }
  }
  function restart() {
    // Ce qui était en route pour l'autre dossier ne doit plus arriver ici
    turn += 1;
    loading.value = false;
    lines.value = [];
    more.value = false;
    error.value = '';
    read();
  }
  watch([boxId, folder, search, unreadOnly, opened], restart, { immediate: true });

  let typing = 0;
  watch(typed, (text) => {
    clearTimeout(typing);
    typing = setTimeout(() => (search.value = text.trim()), 400);
  });
  function searchNow() {
    clearTimeout(typing);
    search.value = typed.value.trim();
  }

  function refresh() {
    if (document.hidden || loading.value) return;
    if (folder.value) read({ quiet: true });
    else readOther();
  }
  let timer = 0;
  onMounted(() => {
    timer = setInterval(refresh, EVERY);
    document.addEventListener('visibilitychange', refresh);
  });
  onBeforeUnmount(() => {
    clearInterval(timer);
    clearTimeout(typing);
    document.removeEventListener('visibilitychange', refresh);
  });

  /**
   * Une ligne par fil reçu, à la place de son dernier message. Les envoyés et les résultats d'une recherche restent un par
   * un : on y cherche un message précis.
   */
  const threads = computed(() => {
    if (folder.value !== 'inbox' || search.value) return lines.value.map((line) => [line]);
    const found = new Map();
    threadsOf(lines.value).forEach((thread, index) => {
      found.set(thread, [...(found.get(thread) ?? []), lines.value[index]]);
    });
    return [...found.values()];
  });

  /* Ce qu'on fait d'un message se voit dans la liste sans la relire */
  function setSeen(uid, seen) {
    const line = lines.value.find((item) => item.uid === uid);
    if (!line || line.seen === seen) return;
    line.seen = seen;
    unread.value = Math.max(0, unread.value + (seen ? -1 : 1));
  }
  function setAnswered(uid) {
    const line = lines.value.find((item) => item.uid === uid);
    if (line) line.answered = true;
  }
  /** `address` : la sienne, si elle vient d'aller sur sa fiche ou d'en partir */
  function setClient(uid, address, client) {
    for (const line of lines.value)
      if (line.uid === uid || (address && line.from.address === address)) line.client = client;
  }

  return {
    typed,
    search,
    searchNow,
    unreadOnly,
    opened,
    lines,
    threads,
    unread,
    more,
    loading,
    error,
    read,
    setSeen,
    setAnswered,
    setClient,
  };
}

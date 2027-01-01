/** The messages of a folder, forty at a time, read again every minute while someone is looking */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { core } from 'decroche';

import { threadsOf } from './threads.js';

const EVERY = 60_000;

/** `folder`: “inbox”, “sent”, or null when looking at something else, which `readOther` reads again */
export function useMessages(boxId, folder, readOther) {
  const typed = ref('');
  const search = ref('');
  const unreadOnly = ref(false);
  /** Sent: all, opened, not opened yet */
  const opened = ref('');

  const lines = ref([]);
  const unread = ref(0);
  const more = ref(false);
  const loading = ref(false);
  const error = ref('');
  /** An answer sent before the search changed arrives too late */
  let turn = 0;

  /** `next`: the older ones, after these. `quiet`: read again by itself, showing nothing if the connection is down. */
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
      // Read again: the start changes, the rest already loaded stays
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
    // What was on its way for the other folder must no longer land here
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
   * One row per thread received, in place of its last message. Sent messages and search results stay one by one:
   * people look for a specific message there.
   */
  const threads = computed(() => {
    if (folder.value !== 'inbox' || search.value) return lines.value.map((line) => [line]);
    const found = new Map();
    threadsOf(lines.value).forEach((thread, index) => {
      found.set(thread, [...(found.get(thread) ?? []), lines.value[index]]);
    });
    return [...found.values()];
  });

  /* What we do with a message shows in the list without reading it again */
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
  /** `address`: their own, if it was just added to their page or removed from it */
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

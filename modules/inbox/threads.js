/**
 * For each message, the place of the first one of its thread: same number, same thread. The subject changes nothing.
 */
export function threadsOf(mails) {
  const parent = mails.map((_, index) => index);
  const rootOf = (index) => {
    let at = index;
    while (parent[at] !== at) at = parent[at];
    return at;
  };
  const seen = new Map();
  mails.forEach(({ messageId, references }, index) => {
    for (const id of [messageId, ...references]) {
      if (!id) continue;
      if (!seen.has(id)) {
        seen.set(id, index);
        continue;
      }
      const [a, b] = [rootOf(seen.get(id)), rootOf(index)];
      parent[Math.max(a, b)] = Math.min(a, b);
    }
  });
  return mails.map((_, index) => rootOf(index));
}

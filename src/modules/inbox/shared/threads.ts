interface Linked {
  messageId: string;
  references: readonly string[];
}

/** Pour chaque message, la place du premier de son fil : même numéro, même fil. L'objet n'y change rien. */
export function threadsOf(mails: readonly Linked[]): number[] {
  const parent = mails.map((_, index) => index);
  const rootOf = (index: number): number => {
    let at = index;
    while (parent[at] !== at) at = parent[at]!;
    return at;
  };
  const seen = new Map<string, number>();
  mails.forEach(({ messageId, references }, index) => {
    for (const id of [messageId, ...references]) {
      if (!id) continue;
      const known = seen.get(id);
      if (known === undefined) {
        seen.set(id, index);
        continue;
      }
      const [a, b] = [rootOf(known), rootOf(index)];
      parent[Math.max(a, b)] = Math.min(a, b);
    }
  });
  return mails.map((_, index) => rootOf(index));
}

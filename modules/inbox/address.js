/** L'adresse d'un message : 2/145, le message 145 de la boîte 2 ; sent/2/145, le même dans les envoyés. Et unsent, new. */
export function readPlace(rest) {
  const named = ['sent', 'unsent', 'new'].includes(rest[0]);
  const [box, uid] = (named ? rest.slice(1) : rest).map(Number);
  const writing = rest[0] === 'new';
  return {
    writing,
    view: named && !writing ? rest[0] : 'inbox',
    box: box || null,
    uid: uid || null,
  };
}
export const pathOf = (view, ...rest) =>
  [view === 'inbox' ? '' : view, ...rest].filter(Boolean).join('/');

/** Un seul « Re: », quel que soit le nombre d'allers-retours */
export const replySubject = (subject) => `Re: ${subject.replace(/^\s*(re\s*:\s*)+/i, '')}`.trim();

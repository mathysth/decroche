/**
 * The address of a message: 2/145, message 145 of mailbox 2; sent/2/145, the same in the sent ones. And unsent, new.
 */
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

/** Only one “Re:”, however many replies */
export const replySubject = (subject) => `Re: ${subject.replace(/^\s*(re\s*:\s*)+/i, '')}`.trim();

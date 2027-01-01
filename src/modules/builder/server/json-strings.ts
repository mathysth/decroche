/**
 * Reads the texts of a flat JSON object while it is still arriving: `{"path":"a.vue","content":"<scr…`. That is how a file shows
 * on screen letter by letter, before the AI has finished writing it.
 */
export function jsonStrings() {
  const values = new Map<string, string>();
  const complete = new Set<string>();
  let inside: 'key' | 'value' | null = null;
  let expectsValue = false;
  let key = '';
  let escape = '';

  const add = (piece: string) => {
    if (inside === 'key') key += piece;
    else values.set(key, values.get(key)! + piece);
  };
  const readEscape = (): string => {
    try {
      return JSON.parse(`"${escape}"`) as string;
    } catch {
      return '';
    }
  };

  return {
    values,
    complete,
    push(chunk: string): void {
      for (const char of chunk) {
        if (!inside) {
          if (char === ':') expectsValue = true;
          else if (char === ',') expectsValue = false;
          else if (char === '"') {
            inside = expectsValue ? 'value' : 'key';
            if (expectsValue) values.set(key, '');
            else key = '';
          }
        } else if (escape) {
          escape += char;
          // \u00e9 takes four more characters, every other escape only one
          if (escape[1] === 'u' && escape.length < 6) continue;
          add(readEscape());
          escape = '';
        } else if (char === '\\') escape = char;
        else if (char === '"') {
          if (inside === 'value') {
            complete.add(key);
            expectsValue = false;
          }
          inside = null;
        } else add(char);
      }
    },
  };
}

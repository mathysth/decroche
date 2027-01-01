import { expect, it } from 'vitest';

import { jsonStrings } from './json-strings.js';

it('reads the texts of an object cut anywhere', () => {
  const input = {
    path: 'pages/Main.vue',
    content: 'line 1\n\t"quoted" \\ back, é 🎉 : , { }',
    after: '',
  };
  const raw = JSON.stringify(input).replace('é', '\\u00e9').replace('🎉', '\\ud83c\\udf89');
  for (const size of [1, 2, 3, 7, raw.length]) {
    const strings = jsonStrings();
    for (let at = 0; at < raw.length; at += size) strings.push(raw.slice(at, at + size));
    expect(Object.fromEntries(strings.values)).toEqual(input);
    expect([...strings.complete]).toEqual(['path', 'content', 'after']);
  }
});

it('gives what has arrived so far', () => {
  const strings = jsonStrings();
  strings.push('{"path":"a.js","content":"const a = \\');
  expect(strings.values.get('content')).toBe('const a = ');
  expect(strings.complete.has('content')).toBe(false);
});

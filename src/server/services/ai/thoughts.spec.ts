import { EventEmitter } from 'node:events';

import type { MessageStream } from '@anthropic-ai/sdk/lib/MessageStream';
import { describe, expect, it } from 'vitest';

import { thoughts } from './thoughts.js';

describe('what the AI is thinking', () => {
  it('passes it on as it comes, one paragraph per thought, from one call to the next', () => {
    const sent: string[] = [];
    const thinking = thoughts((piece) => sent.push(piece));
    for (const words of [['I look ', '', 'at the clients'], ['Two are late']]) {
      const stream = new EventEmitter();
      thinking.follow(stream as unknown as MessageStream);
      stream.emit('streamEvent', { type: 'content_block_start' });
      for (const word of words) stream.emit('thinking', word);
    }
    expect(sent).toEqual(['I look ', 'at the clients', '\n\nTwo are late']);
    expect(thinking.text).toBe('I look at the clients\n\nTwo are late');
  });
});

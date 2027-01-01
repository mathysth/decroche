/** What Claude is thinking, summed up by the API, shown as it comes. Asking for it costs nothing more. */
import type Anthropic from '@anthropic-ai/sdk';
import type { MessageStream } from '@anthropic-ai/sdk/lib/MessageStream';

export const SHOWN_THINKING: Anthropic.ThinkingConfigAdaptive = {
  type: 'adaptive',
  display: 'summarized',
};

/** One answer, over several calls: each new thought is a new paragraph */
export function thoughts(send: (piece: string) => void) {
  let text = '';
  return {
    get text(): string {
      return text;
    },
    follow(stream: MessageStream): void {
      let fresh = true;
      stream.on('streamEvent', (event) => {
        if (event.type === 'content_block_start') fresh = true;
      });
      stream.on('thinking', (delta) => {
        // The API sends empty ones to keep the connection open
        if (!delta) return;
        const piece = fresh && text ? `\n\n${delta}` : delta;
        fresh = false;
        text += piece;
        send(piece);
      });
    },
  };
}

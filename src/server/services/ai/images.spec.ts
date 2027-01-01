import { describe, expect, it } from 'vitest';

import { AI_IMAGE_BYTES, AI_IMAGES_MAX } from '../../../shared/ai-images.js';
import { AiImages, imagesByTurn } from './images.js';

const PNG = Buffer.from('89504e470d0a1a0a', 'hex');
const sent = (content: Buffer, type = 'image/png') => ({ type, data: content.toString('base64') });

describe('images shown to the AI', () => {
  it('reads them, and trusts their content rather than the type announced', () => {
    expect(AiImages.parse([sent(PNG, 'image/jpeg')])).toEqual([
      { type: 'image/png', content: PNG },
    ]);
    expect(AiImages.parse(undefined)).toEqual([]);
  });

  it('refuses what is not an image', () => {
    expect(AiImages.safeParse([sent(Buffer.from('<svg onload=…>'))]).success).toBe(false);
    expect(AiImages.safeParse([{ type: 'image/png', data: 'not base64!' }]).success).toBe(false);
  });

  it('refuses one that is too large, or too many at once', () => {
    const large = Buffer.concat([PNG, Buffer.alloc(AI_IMAGE_BYTES)]);
    expect(AiImages.safeParse([sent(large)]).success).toBe(false);
    const many = Array.from({ length: AI_IMAGES_MAX + 1 }, () => sent(PNG));
    expect(AiImages.safeParse(many).success).toBe(false);
  });

  it('puts them back in the order they were shown', () => {
    const image = (turnId: number, content: string) => ({
      turnId,
      type: 'image/png' as const,
      content: Buffer.from(content),
    });
    const found = imagesByTurn([image(2, 'c'), image(1, 'b'), image(1, 'a')]);
    expect(found.get(1)?.map(({ content }) => content.toString())).toEqual(['a', 'b']);
    expect(found.get(2)).toHaveLength(1);
  });
});

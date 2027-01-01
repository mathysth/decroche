/** Images a person shows to the AI: checked when they arrive, put in its message, and given back to the screen */
import type Anthropic from '@anthropic-ai/sdk';
import type { Response } from 'express';
import { z } from 'zod';

import {
  AI_IMAGE_BYTES,
  AI_IMAGE_TYPES,
  AI_IMAGES_MAX,
  type AiImageType,
} from '../../../shared/ai-images.js';

export interface AiImage {
  type: AiImageType;
  content: Buffer;
}

/** From its first bytes: what the sender says it is can be wrong, and the browser will open it */
function typeOf(content: Buffer): AiImageType | null {
  const ascii = (from: number, to: number) => content.toString('latin1', from, to);
  if (content[0] === 0x89 && ascii(1, 4) === 'PNG') return 'image/png';
  if (content[0] === 0xff && content[1] === 0xd8 && content[2] === 0xff) return 'image/jpeg';
  if (ascii(0, 4) === 'GIF8') return 'image/gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** The `images` field of a question */
export const AiImages = z
  .array(
    z
      .object({
        type: z.enum(AI_IMAGE_TYPES),
        data: z.base64().max(Math.ceil(AI_IMAGE_BYTES / 3) * 4, 'This image is too large.'),
      })
      .transform(({ data }, context): AiImage => {
        const content = Buffer.from(data, 'base64');
        const type = typeOf(content);
        if (type) return { type, content };
        context.addIssue({ code: 'custom', message: 'This image can’t be read.' });
        return z.NEVER;
      }),
  )
  .max(AI_IMAGES_MAX, 'Too many images at once.')
  .default([]);

/** A person's message: the images first, then the text. Without images, the text alone. */
export function messageWith(
  text: string,
  images: readonly AiImage[] = [],
): string | Anthropic.ContentBlockParam[] {
  if (!images.length) return text || '(image)';
  return [
    ...images.map(({ type, content }) => ({
      type: 'image' as const,
      source: { type: 'base64' as const, media_type: type, data: content.toString('base64') },
    })),
    ...(text ? [{ type: 'text' as const, text }] : []),
  ];
}

/** Rows read from the most recent: back in the order they were shown, by exchange */
export function imagesByTurn(
  rows: readonly (AiImage & { turnId: number })[],
): Map<number, AiImage[]> {
  const found = new Map<number, AiImage[]>();
  for (const { turnId, ...image } of rows) found.set(turnId, [image, ...(found.get(turnId) ?? [])]);
  return found;
}

/** Its content never changes at an address */
export const sendImage = (res: Response, { type, content }: AiImage): void => {
  res
    .type(type)
    .set({
      'cache-control': 'private, max-age=86400, immutable',
      'x-content-type-options': 'nosniff',
    })
    .send(content);
};

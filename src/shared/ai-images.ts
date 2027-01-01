/** Images shown to the AI with a question: reduced by the browser, checked again by the server */
export const AI_IMAGES_MAX = 5;
/** In bytes, once reduced. Five of them fit in one request. */
export const AI_IMAGE_BYTES = 2 * 1024 * 1024;
export const AI_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
export type AiImageType = (typeof AI_IMAGE_TYPES)[number];

/** As it is sent; `data` in base64 */
export interface SentImage {
  type: AiImageType;
  data: string;
}

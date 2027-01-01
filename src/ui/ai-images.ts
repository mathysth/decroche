/** Images to show the AI with the next message: picked, pasted or dropped, and made smaller before they leave */
import { computed, ref } from 'vue';

import {
  AI_IMAGE_BYTES,
  AI_IMAGE_TYPES,
  AI_IMAGES_MAX,
  type AiImageType,
  type SentImage,
} from '../shared/ai-images';
import { tr } from '../shared/i18n';
import { toast } from './feedback';

/** Longest side, in pixels: a screenshot stays readable, and costs less than in full size */
const SIDE = 2000;
/** Below this, a file that is not too wide goes as it is */
const LIGHT = 600 * 1024;

const isSendable = (type: string): type is AiImageType =>
  (AI_IMAGE_TYPES as readonly string[]).includes(type);

const asAddress = (file: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('read'));
    reader.readAsDataURL(file);
  });

/** A `data:` address, small enough to send */
async function prepare(file: Blob): Promise<string> {
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, SIDE / Math.max(image.width, image.height));
    if (scale === 1 && file.size <= LIGHT && isSendable(file.type)) return await asAddress(file);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d')!;
    // JPEG has no transparency: without this, it would turn black
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const fits = [0.9, 0.75, 0.5]
      .map((quality) => canvas.toDataURL('image/jpeg', quality))
      .find((address) => address.length * 0.75 <= AI_IMAGE_BYTES);
    if (!fits) throw new Error('size');
    return fits;
  } finally {
    image.close();
  }
}

const imagesIn = (data: DataTransfer | null): File[] =>
  [...(data?.files ?? [])].filter(({ type }) => type.startsWith('image/'));

export function useAiImages() {
  /** `data:` addresses, to show and to send */
  const list = ref<string[]>([]);
  const preparing = ref(0);

  async function add(files: readonly File[]): Promise<void> {
    const room = AI_IMAGES_MAX - list.value.length - preparing.value;
    if (files.length > room) toast(tr('{count} images at most.', { count: AI_IMAGES_MAX }));
    const taken = files.slice(0, Math.max(0, room));
    preparing.value += taken.length;
    for (const file of taken) {
      try {
        list.value.push(await prepare(file));
      } catch {
        toast(tr('“{name}” can’t be read as an image.', { name: file.name }), 'danger');
      } finally {
        preparing.value -= 1;
      }
    }
  }
  return {
    list,
    preparing: computed(() => preparing.value > 0),
    full: computed(() => list.value.length + preparing.value >= AI_IMAGES_MAX),
    add,
    remove: (at: number): void => void list.value.splice(at, 1),
    /** Empties the list and returns what was in it */
    take: (): string[] => list.value.splice(0),
    /** They could not leave: put back */
    restore: (images: readonly string[]): void => void list.value.unshift(...images),
    /** Pasted text goes on into the field */
    onPaste(event: ClipboardEvent): void {
      const files = imagesIn(event.clipboardData);
      const types = event.clipboardData?.types ?? [];
      // Copied from a spreadsheet or a document, text comes with its picture: the text is what was wanted
      const written = types.includes('text/html') && types.includes('text/plain');
      if (!files.length || written) return;
      event.preventDefault();
      void add(files);
    },
    /** Without this, the browser would open the dropped file instead of the app */
    onDragOver(event: DragEvent): void {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
    },
    onDrop(event: DragEvent): void {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      const files = imagesIn(event.dataTransfer);
      if (files.length) void add(files);
      else toast(tr('Only images can be dropped here.'));
    },
  };
}
export type AiImagesToSend = ReturnType<typeof useAiImages>;

/** As the server expects them */
export const sentImages = (addresses: readonly string[]): SentImage[] =>
  addresses.map((address) => {
    const [, type, data] = /^data:([^;]+);base64,(.*)$/s.exec(address)!;
    return { type: type as AiImageType, data: data! };
  });

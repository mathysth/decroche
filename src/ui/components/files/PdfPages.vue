<script setup lang="ts">
/** Un PDF dessiné page par page : la bibliothèque ne se charge qu'ici, et une page qu'au moment où on y arrive */
import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';

import { tr } from '../../../shared/i18n';
import { safeUrl } from '../../../shared/safe-url';
import { scrollMotion } from '../../scroll';
import LoadState from '../../settings/shared/LoadState.vue';
import { openPdf } from './pdf';

const props = defineProps<{ bytes: Uint8Array }>();

/** Un lien du document : vers un site, ou vers une autre de ses pages */
interface PageLink {
  url: string | null;
  page: number | null;
  /** En pour cent de la page */
  style: Record<'left' | 'top' | 'width' | 'height', string>;
}
const pages = ref<{ ratio: number; links: PageLink[] }[]>([]);
const error = ref<string | null>(null);
const list = ref<HTMLElement | null>(null);
let task: PDFDocumentLoadingTask | null = null;
let observer: IntersectionObserver | null = null;
let gone = false;

async function draw(document: PDFDocumentProxy, canvas: HTMLCanvasElement): Promise<void> {
  const page = await document.getPage(Number(canvas.dataset.page));
  const width = canvas.clientWidth * Math.min(window.devicePixelRatio || 1, 2);
  const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  canvas.style.aspectRatio = `${viewport.width} / ${viewport.height}`;
  await page.render({ canvas, viewport }).promise;
  pages.value[page.pageNumber - 1]!.links = await linksOf(document, page);
}

async function linksOf(document: PDFDocumentProxy, page: PDFPageProxy): Promise<PageLink[]> {
  const viewport = page.getViewport({ scale: 1 });
  const links: PageLink[] = [];
  for (const { subtype, url, dest, rect } of await page.getAnnotations()) {
    if (subtype !== 'Link') continue;
    const href = safeUrl(url as string | undefined);
    const target = href ? null : await pageOf(document, dest);
    if (!href && target === null) continue;
    const [x1, y1] = viewport.convertToViewportPoint(rect[0], rect[1]) as number[];
    const [x2, y2] = viewport.convertToViewportPoint(rect[2], rect[3]) as number[];
    const percent = (part: number, whole: number) => `${(100 * part) / whole}%`;
    links.push({
      url: href,
      page: target,
      style: {
        left: percent(Math.min(x1!, x2!), viewport.width),
        top: percent(Math.min(y1!, y2!), viewport.height),
        width: percent(Math.abs(x2! - x1!), viewport.width),
        height: percent(Math.abs(y2! - y1!), viewport.height),
      },
    });
  }
  return links;
}

/** Null : le document mène à une page qui n'existe pas */
async function pageOf(document: PDFDocumentProxy, dest: unknown): Promise<number | null> {
  try {
    const place = typeof dest === 'string' ? await document.getDestination(dest) : dest;
    if (!Array.isArray(place)) return null;
    return typeof place[0] === 'number' ? place[0] : await document.getPageIndex(place[0]);
  } catch {
    return null;
  }
}
const goTo = (page: number) =>
  list.value?.children[page]?.scrollIntoView({ behavior: scrollMotion(), block: 'start' });

onMounted(async () => {
  try {
    task = await openPdf(props.bytes);
    // Fermé pendant que la bibliothèque arrivait
    if (gone) return void task.destroy();
    const document = await task.promise;
    const { width, height } = (await document.getPage(1)).getViewport({ scale: 1 });
    pages.value = Array.from({ length: document.numPages }, () => ({
      ratio: width / height,
      links: [],
    }));
    await nextTick();
    if (gone || !list.value) return;
    observer = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          if (!isIntersecting) continue;
          observer?.unobserve(target);
          // Une page abîmée reste blanche, les autres se lisent
          void draw(document, target as HTMLCanvasElement).catch(() => undefined);
        }
      },
      { root: null, rootMargin: '600px' },
    );
    for (const canvas of list.value.querySelectorAll('canvas')) observer.observe(canvas);
  } catch (e) {
    if (gone) return;
    error.value =
      (e as Error | null)?.name === 'PasswordException'
        ? tr('Ce PDF demande un mot de passe : enregistre-le pour l’ouvrir.')
        : tr('Ce PDF ne s’affiche pas ici : enregistre-le pour l’ouvrir.');
  }
});
onBeforeUnmount(() => {
  gone = true;
  observer?.disconnect();
  void task?.destroy();
});
</script>

<template>
  <p v-if="error" role="alert">{{ error }}</p>
  <LoadState v-else-if="!pages.length" :ready="false" :error="null" />
  <div v-else ref="list" class="pages">
    <div v-for="(page, index) in pages" :key="index" class="page">
      <canvas
        :data-page="index + 1"
        :style="{ aspectRatio: page.ratio }"
        role="img"
        :aria-label="tr('Page {page} sur {total}', { page: index + 1, total: pages.length })"
      ></canvas>
      <template v-for="(link, at) in page.links" :key="at">
        <a
          v-if="link.url"
          :href="link.url"
          :style="link.style"
          :title="link.url"
          :aria-label="link.url"
          target="_blank"
          rel="noopener noreferrer"
        ></a>
        <button
          v-else
          type="button"
          :style="link.style"
          :aria-label="tr('Aller à la page {page}', { page: link.page! + 1 })"
          @click="goTo(link.page!)"
        ></button>
      </template>
    </div>
  </div>
</template>

<style scoped>
.pages {
  display: grid;
  gap: 16px;
  width: min(100%, 900px);
}

.page {
  position: relative;
}

.page > :is(a, button) {
  position: absolute;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: none;
  cursor: pointer;
}

.page > :is(a, button):hover {
  background: color-mix(in srgb, var(--call) 22%, transparent);
}

canvas {
  display: block;
  width: 100%;
  border-radius: var(--r-sm);
  background: #fff;
}
</style>

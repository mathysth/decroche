/** The PDF library loads only at the first PDF shown, full size or small */
import type { PDFDocumentLoadingTask } from 'pdfjs-dist';
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

export async function openPdf(bytes: Uint8Array): Promise<PDFDocumentLoadingTask> {
  const pdf = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdf.GlobalWorkerOptions.workerSrc = worker;
  // It takes ownership of the bytes: pass a copy, so the file can be reopened
  return pdf.getDocument({ data: bytes.slice() });
}

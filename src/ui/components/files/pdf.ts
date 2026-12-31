/** La bibliothèque PDF ne se charge qu'au premier PDF montré, en grand ou en petit */
import type { PDFDocumentLoadingTask } from 'pdfjs-dist';
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

export async function openPdf(bytes: Uint8Array): Promise<PDFDocumentLoadingTask> {
  const pdf = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdf.GlobalWorkerOptions.workerSrc = worker;
  // Elle prend les octets pour elle : une copie, pour pouvoir le rouvrir
  return pdf.getDocument({ data: bytes.slice() });
}

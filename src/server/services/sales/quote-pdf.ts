/** PDF d'un devis, imprimé par Chromium */
import type { QuoteContent, SaleQuote } from '../../../shared/sales.js';
import { brandFontCss, launchBrowser } from '../browser/index.js';
import { buildQuoteHtml } from './quote-html.js';

export async function quotePdf(quote: SaleQuote & { content: QuoteContent }): Promise<Buffer> {
  return documentPdf(buildQuoteHtml(quote, await brandFontCss()));
}

export async function documentPdf(html: string): Promise<Buffer> {
  const browser = await launchBrowser();
  try {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    // Page autonome (police en data: URI) : aucune requête réseau
    await page.route('**/*', (route) => route.abort());
    await page.setContent(html, { waitUntil: 'load', timeout: 15_000 });
    return await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '18mm', right: '18mm', bottom: '18mm', left: '18mm' },
    });
  } finally {
    await browser.close().catch(() => undefined);
  }
}

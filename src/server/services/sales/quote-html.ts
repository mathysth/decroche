/** Page A4 d'un devis ; fonction pure, imprimée en PDF par quote-pdf.ts */
import { formatter, quoteDiscountCents } from '../../../shared/base/index.js';

import {
  depositCents,
  lineTotals,
  type Billing,
  type QuoteContent,
  type SaleQuote,
} from '../../../shared/sales.js';
import { escapeHtml } from '../outbox/message.js';
import { documentRichText } from './document-rich-text.js';

const fmt = formatter('fr');
const euros = (cents: number) => escapeHtml(fmt.cents(cents));
const day = (value: string) =>
  escapeHtml(fmt.date(`${value}T12:00:00Z`, 'long', { timeZone: 'UTC' }));
const multiline = (value: string) => escapeHtml(value).replace(/\r?\n/g, '<br>');

const SUFFIX: Record<Billing, string> = { once: '', monthly: ' / mois', yearly: ' / an' };

export function buildQuoteHtml(
  quote: Pick<SaleQuote, 'issuedOn' | 'validUntil'> & {
    number: string | null;
    content: QuoteContent;
  },
  fontCss: string,
): string {
  const { seller, client, lines, depositPercent, details } = quote.content;
  const totals = lineTotals(lines);
  const deposit = depositCents(totals.onceCents, depositPercent);
  const overall = lines.find(({ price }) => price?.totalDiscount)?.price?.totalDiscount;
  const totalShare = lines.reduce((sum, line) => sum + (line.price?.totalShareCents ?? 0), 0);
  const totalRows = [
    totals.onceCents > 0 && ['Total à payer une fois', euros(totals.onceCents)],
    totals.monthlyCents > 0 && ['Abonnement', `${euros(totals.monthlyCents)} / mois`],
    totals.yearlyCents > 0 && ['Abonnement annuel', `${euros(totals.yearlyCents)} / an`],
  ].filter((row): row is string[] => Array.isArray(row));

  let payment = '';
  if (totals.onceCents > 0)
    payment =
      deposit > 0 && deposit < totals.onceCents
        ? `Acompte de ${depositPercent} % à la commande, soit ${euros(deposit)}. Solde de ${euros(totals.onceCents - deposit)} à la livraison.`
        : deposit > 0
          ? `Paiement de ${euros(totals.onceCents)} à la commande.`
          : `Paiement de ${euros(totals.onceCents)} à la livraison.`;

  const party = (parts: (string | null)[]) =>
    parts
      .filter((part): part is string => !!part)
      .map((part) => `<p>${multiline(part)}</p>`)
      .join('');

  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:">
<title>${quote.number ? `Devis ${escapeHtml(quote.number)}` : 'Aperçu du devis'}</title>
<style>
${fontCss}
* { box-sizing: border-box; margin: 0; }
body { font: 10.5pt/1.5 'Figtree Variable', system-ui, sans-serif; color: #13293d; }
header { display: flex; justify-content: space-between; align-items: flex-end; padding-bottom: 14pt; border-bottom: 1.5pt solid #13293d; }
h1 { font-size: 24pt; line-height: 1.1; font-weight: 650; }
.number { margin-top: 3pt; color: #4a5d70; }
.dates { text-align: right; color: #4a5d70; }
.parties { display: grid; grid-template-columns: 1fr 1fr; gap: 24pt; margin: 22pt 0 26pt; }
.parties h2, .block h2 { margin-bottom: 4pt; font-size: 9.5pt; font-weight: 500; color: #5f7184; }
.parties strong { font-size: 12pt; font-weight: 600; }
.parties p { overflow-wrap: anywhere; }
table { width: 100%; border-collapse: collapse; }
th { padding: 0 0 6pt; border-bottom: 1pt solid #cbd5de; font-size: 9.5pt; font-weight: 500; color: #5f7184; text-align: left; }
td { padding: 9pt 0; border-bottom: 1pt solid #ecf0f4; vertical-align: top; overflow-wrap: anywhere; }
tr { break-inside: avoid; }
.desc { margin-top: 2pt; font-size: 9.5pt; color: #4a5d70; }
.amount { width: 130pt; padding-left: 12pt; text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.totals { width: 270pt; margin: 12pt 0 0 auto; }
.totals div { display: flex; justify-content: space-between; gap: 12pt; padding: 3pt 0; font-size: 12pt; font-weight: 600; font-variant-numeric: tabular-nums; }
.totals p { margin-top: 4pt; font-size: 9pt; color: #5f7184; text-align: right; }
.block { margin-top: 20pt; }
.block h2, .rich h3, .rich h4, .rich h5 { break-after: avoid; }
.rich { overflow-wrap: anywhere; }
.rich :is(ul, ol) { padding-left: 18pt; margin-top: 3pt; }
.rich > * + * { margin-top: 3pt; }
.sign { display: grid; grid-template-columns: 1fr 1fr; gap: 24pt; margin-top: 28pt; break-inside: avoid; }
.sign div { min-height: 88pt; padding: 10pt 12pt; border: 1pt solid #cbd5de; border-radius: 6pt; font-size: 9.5pt; color: #4a5d70; }
${
  quote.number === null
    ? `@media screen {
body { max-width: 210mm; margin-inline: auto; padding: clamp(14px, 5vw, 45px); }
.amount { width: auto; }
.totals { max-width: 100%; }
@media (max-width: 380px) { .parties, .sign { gap: 12pt; } }
}`
    : ''
}
</style></head><body>
<header>
  <div><h1>Devis</h1><p class="number">${quote.number ? `N° ${escapeHtml(quote.number)}` : 'Aperçu · numéro attribué à la création'}</p></div>
  <div class="dates"><p>Établi le ${day(quote.issuedOn)}</p><p>Valable jusqu’au ${day(quote.validUntil)}</p></div>
</header>
<section class="parties">
  <div><h2>De</h2><strong>${escapeHtml(seller.name)}</strong>${party([
    seller.legalForm,
    seller.address,
    seller.siret && `SIRET ${seller.siret}`,
    seller.email,
    seller.phone,
  ])}</div>
  <div><h2>Pour</h2><strong>${escapeHtml(client.name)}</strong>${party([
    client.address,
    client.siret && `SIRET ${client.siret}`,
    client.email,
  ])}</div>
</section>
<table>
  <thead><tr><th>Prestation</th><th class="amount">Montant</th></tr></thead>
  <tbody>${lines
    .map((line) => {
      const gross = line.price?.grossCents ?? line.amountCents;
      const discount = line.price?.discount;
      const savings = quoteDiscountCents(gross, discount);
      const suffix = SUFFIX[line.billing];
      return `<tr><td>${multiline(line.label)}${line.description ? `<div class="desc rich">${documentRichText(line.description)}</div>` : ''}
        ${discount ? `<p class="desc">${multiline(discount.label || 'Remise')}${discount.value && discount.type === 'percent' ? ` (${discount.value} %)` : ''}</p>` : ''}${discount?.description ? `<p class="desc">${multiline(discount.description)}</p>` : ''}</td>
        <td class="amount">${euros(gross)}${suffix}${savings > 0 ? `<p class="desc">−${euros(savings)}${suffix}</p>` : ''}</td></tr>`;
    })
    .join('')}</tbody>
</table>
<div class="totals">${
    overall
      ? `<div><span>${multiline(overall.label || 'Remise sur le montant unique')}${overall.value && overall.type === 'percent' ? ` (${overall.value} %)` : ''}</span><span>${totalShare > 0 ? `−${euros(totalShare)}` : ''}</span></div>
${overall.description ? `<p>${multiline(overall.description)}</p>` : ''}`
      : ''
  }${totalRows
    .map(([label, value]) => `<div><span>${label}</span><span>${value}</span></div>`)
    .join('')}${seller.vatNote ? `<p>${escapeHtml(seller.vatNote)}</p>` : ''}</div>
${details ? `<section class="block"><h2>Précisions</h2><div class="rich">${documentRichText(details)}</div></section>` : ''}
${payment ? `<section class="block"><h2>Paiement</h2><p>${payment}</p></section>` : ''}
<section class="sign">
  <div>Bon pour accord, date et signature du client</div>
  <div>${escapeHtml(seller.name)}</div>
</section>
</body></html>`;
}

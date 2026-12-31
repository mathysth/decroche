import {
  depositCents,
  documentRichText,
  escapeHtml,
  formatter,
  lineTotals,
} from '../../../sdk/server.js';
import { contractEnd, type SaleContract } from '../shared/contracts.js';

const fmt = formatter('fr');
const money = (cents: number) => escapeHtml(fmt.cents(cents));
const day = (value: string) =>
  escapeHtml(fmt.date(`${value}T12:00:00Z`, 'long', { timeZone: 'UTC' }));
const text = (value: string) => escapeHtml(value).replace(/\r?\n/g, '<br>');

export function contractHtml(contract: SaleContract, fonts: string): string {
  const { seller, client, lines, depositPercent } = contract.content;
  const totals = lineTotals(lines);
  const end = contractEnd(contract);
  const first = day(contract.firstRecurringOn ?? contract.startsOn);
  const due = day(contract.balanceOn ?? contract.startsOn);
  const advance = depositCents(totals.onceCents, depositPercent);
  const section = (label: string, value: string | null) =>
    value
      ? `<section><h2>${label}</h2><div class="rich">${documentRichText(value)}</div></section>`
      : '';
  const party = (label: string, name: string, parts: (string | null)[]) =>
    `<section><h2>${label}</h2><p><strong>${text(name)}</strong></p>${parts
      .filter(Boolean)
      .map((part) => `<p>${text(part!)}</p>`)
      .join('')}</section>`;

  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${text(contract.title)}</title>
<style>
${fonts}
* { box-sizing: border-box; }
body { margin: 0; color: #13293d; font: 10.5pt/1.5 'Figtree Variable', system-ui, sans-serif; overflow-wrap: anywhere; }
h1 { margin: 2pt 0 0; font-size: 24pt; line-height: 1.15; } h2 { margin: 0 0 4pt; font-size: 12pt; }
p { margin: 0; } header { padding-bottom: 12pt; border-bottom: 1.5pt solid #13293d; }
main { margin-top: 16pt; } main > section, .parties { margin: 0 0 15pt; }
.parties, .sign { display: grid; grid-template-columns: 1fr 1fr; gap: 20pt; break-inside: avoid; }
.sign div { min-height: 72pt; padding: 8pt; border: 1px solid #cbd5de; }
ul, ol { padding-left: 18pt; margin: 4pt 0; }
h2, .rich :is(h3, h4, h5) { break-after: avoid; }
.rich :is(h3, h4, h5) { font-size: 11pt; margin: 8pt 0 3pt; }
.rich > * + * { margin-top: 4pt; }
</style></head><body>
<header><p>Contrat de prestation${contract.finalizedAt ? '' : ' · Brouillon'}</p><h1>${text(contract.title)}</h1></header>
<main>
<div class="parties">
${party('Prestataire', seller.name, [seller.legalForm, seller.address, seller.siret ? `SIRET ${seller.siret}` : null, seller.email, seller.phone])}
${party('Client', client.name, [client.address, client.siret ? `SIRET ${client.siret}` : null, client.email])}
</div>
<section><h2>Durée</h2><p>Début le ${day(contract.startsOn)}.${end ? ` Engagement de ${contract.commitmentMonths} mois, jusqu’au ${day(end)} exclu.` : ''}</p>
${contract.quoteNumber ? `<p>Devis de référence ${text(contract.quoteNumber)}.</p>` : ''}</section>
${section('Prestations', contract.services)}
<section><h2>Prix et échéances</h2><ul>
${lines.map((line) => `<li>${text(line.label)} — ${money(line.amountCents)}${line.billing === 'monthly' ? ' / mois' : line.billing === 'yearly' ? ' / an' : ''}${line.description ? `<div class="rich">${documentRichText(line.description)}</div>` : ''}</li>`).join('')}
</ul>
${
  totals.onceCents
    ? advance > 0 && advance < totals.onceCents
      ? `<p>Acompte de ${money(advance)} le ${day(contract.startsOn)}. Solde de ${money(totals.onceCents - advance)} le ${due}.</p>`
      : `<p>Paiement unique de ${money(totals.onceCents)} le ${due}.</p>`
    : ''
}
${totals.monthlyCents ? `<p>${money(totals.monthlyCents)} chaque mois à partir du ${first}.</p>` : ''}
${totals.yearlyCents ? `<p>${money(totals.yearlyCents)} chaque année à partir du ${first}.</p>` : ''}
${seller.vatNote ? `<p>${text(seller.vatNote)}</p>` : ''}
</section>
${section('Conditions du prestataire', contract.providerTerms)}
${section('Conditions du client', contract.clientTerms)}
${section('Fin, renouvellement et résiliation', contract.endTerms)}
<div class="sign"><div>Date et signature du prestataire</div><div>Date et signature du client</div></div>
</main></body></html>`;
}

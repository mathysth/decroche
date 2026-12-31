/**
 * Un contrat ne change qu'ici : ses montants viennent de la vente ou de son devis, et une fois validé rien n'y bouge. Accepté,
 * il dit à la vente ce qui est dû et quand.
 */
import { action, core, on, task } from 'decroche';

import { cleaned, planOf, problemOf } from './contracts.js';

const contractOf = async (saleId) =>
  (await core.data.list({ collection: 'contracts', where: { saleId } }))[0] ?? null;
const change = ({ id, updatedAt: since }, data, log) =>
  core.data.update({ collection: 'contracts', id, since, data, log });

/** `since` : le updatedAt du brouillon ouvert, null s'il n'y en avait pas. `validate` : le fige. */
action('save', async ({ saleId, since, validate, quoteId, ...form }) => {
  const contract = await contractOf(saleId);
  if (contract?.finalizedAt || (contract?.updatedAt ?? null) !== since)
    throw new Error(
      'Le contrat a été modifié ou validé ailleurs. Recharge la page pour le relire.',
    );
  const sale = await core.sales.get({ id: saleId });
  const quote = sale.quotes.find(({ id }) => id === quoteId);
  if (quoteId && !quote) throw new Error('Choisis un devis de cette vente.');
  const { lines, depositPercent } = quote ? await core.sales.quote({ id: quoteId }) : sale;
  const data = {
    ...cleaned(form, lines),
    saleId,
    quoteId: quote?.id ?? null,
    quoteNumber: quote?.number ?? null,
    seller: await core.sales.seller(),
    lines,
    depositPercent,
    finalizedAt: validate ? new Date().toISOString() : null,
  };
  if (problemOf(data))
    throw new Error('Il manque quelque chose à ce contrat, ou une date ne va pas.');
  const log = validate ? 'finalized' : 'saved';
  return contract
    ? change(contract, data, log)
    : core.data.create({ collection: 'contracts', data, log });
});

/** Il est déjà demain quelque part : le jour de la personne n'est pas celui du serveur */
const latestDay = () => new Date(Date.now() + 14 * 3_600_000).toISOString().slice(0, 10);
action('accept', async ({ saleId, acceptedOn }) => {
  const contract = await contractOf(saleId);
  if (contract?.acceptedOn) return contract;
  const sale = await core.sales.get({ id: saleId });
  if (!contract?.finalizedAt) throw new Error('Valide le contrat avant de noter son acceptation.');
  if (sale.status === 'lost')
    throw new Error('Cette vente est perdue. Rouvre-la avant de noter l’acceptation.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(acceptedOn ?? '') || acceptedOn > latestDay())
    throw new Error('Indique le jour où le client a déjà accepté.');
  // La vente d'abord : si elle refuse, le contrat attend toujours
  await core.sales.update({
    id: saleId,
    status: sale.status === 'proposed' ? 'sold' : sale.status,
    soldOn: sale.soldOn ?? acceptedOn,
    lines: contract.lines,
    depositPercent: contract.depositPercent,
    plan: planOf(contract),
  });
  return change(contract, { acceptedOn }, 'accepted');
});

/** Le PDF signé, déjà déposé dans core.files ; il remplace celui d'avant */
action('signed', async ({ saleId, fileId }) => {
  const contract = await contractOf(saleId);
  if (!contract?.finalizedAt) throw new Error('Valide le contrat avant d’y joindre le PDF signé.');
  const file = (await core.files.list({})).find(({ id }) => id === fileId);
  if (!file) throw new Error('Ce fichier n’est plus là. Ajoute-le à nouveau.');
  await change(contract, { signedFileId: file.id, signedAt: file.addedAt }, 'signed');
  if (contract.signedFileId) await core.files.remove({ id: contract.signedFileId });
});

/** Un contrat part avec sa vente : son PDF signé aussi. Une heure : le temps qu'un envoi trouve son contrat. */
async function removeOrphans() {
  const before = new Date(Date.now() - 3_600_000).toISOString();
  for (const { id, addedAt } of await core.files.list({}))
    if (
      addedAt < before &&
      !(await core.data.count({ collection: 'contracts', where: { signedFileId: id } }))
    )
      await core.files.remove({ id });
}
on('sale.changed', async ({ data }) => {
  if (data.action === 'sale.deleted') await removeOrphans();
});
task('files', 'day', removeOrphans);

/**
 * A contract only changes here: its amounts come from the sale or its quote, and once final nothing moves. Once
 * accepted, it tells the sale what is due and when.
 */
import { action, core, on, task } from 'decroche';

import { cleaned, planOf, problemOf } from './contracts.js';

const contractOf = async (saleId) =>
  (await core.data.list({ collection: 'contracts', where: { saleId } }))[0] ?? null;
const change = ({ id, updatedAt: since }, data, log) =>
  core.data.update({ collection: 'contracts', id, since, data, log });

/** `since`: the updatedAt of the draft that was open, null if there was none. `validate`: freezes it. */
action('save', async ({ saleId, since, validate, quoteId, ...form }) => {
  const contract = await contractOf(saleId);
  if (contract?.finalizedAt || (contract?.updatedAt ?? null) !== since)
    throw new Error(
      'The contract was changed or finalized elsewhere. Reload the page to read it again.',
    );
  const sale = await core.sales.get({ id: saleId });
  const quote = sale.quotes.find(({ id }) => id === quoteId);
  if (quoteId && !quote) throw new Error('Choose a quote from this sale.');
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
    throw new Error('Something is missing from this contract, or a date is wrong.');
  const log = validate ? 'finalized' : 'saved';
  return contract
    ? change(contract, data, log)
    : core.data.create({ collection: 'contracts', data, log });
});

/** It is already tomorrow somewhere: the person's day is not the server's */
const latestDay = () => new Date(Date.now() + 14 * 3_600_000).toISOString().slice(0, 10);
action('accept', async ({ saleId, acceptedOn }) => {
  const contract = await contractOf(saleId);
  if (contract?.acceptedOn) return contract;
  const sale = await core.sales.get({ id: saleId });
  if (!contract?.finalizedAt)
    throw new Error('Finalize the contract before recording its acceptance.');
  if (sale.status === 'lost')
    throw new Error('This sale is lost. Reopen it before recording the acceptance.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(acceptedOn ?? '') || acceptedOn > latestDay())
    throw new Error('Enter the day the client accepted, not a future one.');
  // The sale first: if it refuses, the contract is still waiting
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

/** The signed PDF, already uploaded to core.files; it replaces the previous one */
action('signed', async ({ saleId, fileId }) => {
  const contract = await contractOf(saleId);
  if (!contract?.finalizedAt)
    throw new Error('Finalize the contract before adding the signed PDF.');
  const file = (await core.files.list({})).find(({ id }) => id === fileId);
  if (!file) throw new Error('This file is gone. Add it again.');
  await change(contract, { signedFileId: file.id, signedAt: file.addedAt }, 'signed');
  if (contract.signedFileId) await core.files.remove({ id: contract.signedFileId });
});

/** A contract goes away with its sale, and its signed PDF too. One hour: enough for an upload to find its contract. */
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

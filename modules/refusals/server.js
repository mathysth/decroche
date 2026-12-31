/** Ce qui se passe sans la page : chaque refus est lu et rangé, et l'IA écrit synthèses et e-mails quand on le demande */
import { action, core, on } from 'decroche';

import {
  addReason,
  addRefusal,
  change,
  counted,
  list,
  loadRefusals,
  remove,
  withClients,
} from './data.js';
import {
  normalizeReading,
  normalizeRecontact,
  normalizeSynthesis,
  READING_SCHEMA,
  READING_SYSTEM,
  readingPrompt,
  RECONTACT_SCHEMA,
  RECONTACT_SYSTEM,
  recontactPrompt,
  SYNTHESIS_SCHEMA,
  SYNTHESIS_SYSTEM,
  synthesisPrompt,
  withInstructions,
} from './reading.js';
import { callsToRead, isToRead, isWorking, matching, OTHER, sameFilters } from './refusals.js';

const tell = (clientId = null, data = {}) => core.events.emit({ name: 'changed', clientId, data });
async function onlyAdmin() {
  if ((await core.team.me())?.role !== 'admin')
    throw new Error('Seul un administrateur peut faire ça.');
}
const kindNames = async () =>
  new Map((await core.clients.kinds()).map(({ key, label }) => [key, label]));

/* ---- Ranger un refus ------------------------------------------------------------------------------------------------------ */
/** L'heure de départ sert de numéro : corrigé ou annulé pendant que l'IA lit, ce qu'elle rend ne vaut plus */
async function read(id) {
  const startedAt = new Date().toISOString();
  const refusal = await change('refusals', id, { startedAt, failure: null });
  const { clientId, note } = refusal;
  const isMine = async () => {
    const now = await core.data.get({ collection: 'refusals', id }).catch(() => null);
    return now?.startedAt === startedAt;
  };
  await tell(clientId);
  try {
    const [client, kinds, settings, reasons] = await Promise.all([
      core.clients.get({ id: clientId }),
      kindNames(),
      core.settings.get(),
      list('reasons'),
    ]);
    const answer = await core.ai.extract({
      system: withInstructions(READING_SYSTEM, settings.reading),
      prompt: readingPrompt(refusal, reasons, kinds.get(client.activity)),
      schema: READING_SCHEMA,
      light: true,
      clientId,
    });
    if (!(await isMine())) return;
    // La liste a pu changer pendant la lecture
    const { proposed, ...found } = normalizeReading(answer, note, await list('reasons'));
    if (proposed) {
      const { id: reasonId } = await addReason({ ...proposed, status: 'proposed' });
      found.reasonIds.push(reasonId);
    }
    await change('refusals', id, {
      ...found,
      startedAt: null,
      readAt: new Date().toISOString(),
      edited: false,
    });
  } catch (error) {
    if (await isMine()) await change('refusals', id, { startedAt: null, failure: error.message });
  } finally {
    await tell(clientId);
  }
}

on('lead.refused', async ({ clientId, data: { note, ...from } }) => {
  if (note?.trim()) await read((await addRefusal({ clientId, note, ...from })).id);
});
on('lead.unrefused', async ({ clientId, data: { callId, eventId } }) => {
  for (const refusal of await list('refusals', { clientId }))
    if ((callId && refusal.callId === callId) || (eventId && refusal.eventId === eventId))
      await remove('refusals', refusal.id);
  await tell(clientId);
});

/** Un commercial fait lire ce qu'il vient de noter ; relire un refus déjà rangé change ce que l'équipe a sous les yeux */
action('read', async ({ id }) => {
  if (!isToRead(await core.data.get({ collection: 'refusals', id }))) await onlyAdmin();
  await read(id);
});

/** Ceux qui attendent, et ceux des appels passés quand ce module était éteint */
action('catchUp', async () => {
  await onlyAdmin();
  const calls = await core.calls.list({ outcome: 'pas_interesse', limit: 5000 });
  for (const { id: callId, clientId, note, at } of callsToRead(calls, await list('refusals')))
    await addRefusal({ clientId, source: 'call', callId, note, refusedAt: at });
  for (const { id } of counted(await loadRefusals())) {
    const now = await core.data.get({ collection: 'refusals', id }).catch(() => null);
    if (now && isToRead(now)) await read(id);
  }
  await tell(null, { caughtUp: true });
});

/* ---- Raisons -------------------------------------------------------------------------------------------------------------- */
/** Les refus de `from` passent dans `into`, puis `from` disparaît */
action('merge', async ({ from, into }) => {
  await onlyAdmin();
  const reasons = await list('reasons');
  const source = reasons.find(({ id }) => id === from);
  if (!source || source.slug === OTHER || from === into || !reasons.some(({ id }) => id === into))
    throw new Error('Choisis une autre raison.');
  for (const { id, reasonIds } of await list('refusals'))
    if (reasonIds.includes(from))
      await change('refusals', id, {
        reasonIds: [...new Set(reasonIds.map((other) => (other === from ? into : other)))],
      });
  for (const { id } of await list('recontacts', { where: { reasonId: from } }))
    await change('recontacts', id, { reasonId: into });
  await remove('reasons', from);
});

/* ---- Synthèse --------------------------------------------------------------------------------------------------------------- */
/** Une par choix de filtres : la refaire remplace l'ancienne, qui reste là si l'IA échoue */
action('synthesize', async ({ filters }) => {
  await onlyAdmin();
  const startedAt = new Date().toISOString();
  const known = (await list('syntheses', { sort: 'madeAt', desc: true })).find((other) =>
    sameFilters(other.filters, filters),
  );
  if (known && isWorking(known)) return;
  const { id } = known
    ? await change('syntheses', known.id, { startedAt, failure: null })
    : await core.data.create({
        collection: 'syntheses',
        data: { filters, content: null, count: 0, madeAt: null, startedAt, failure: null },
      });
  await tell();
  try {
    const [rows, reasons, kinds, settings] = await Promise.all([
      loadRefusals().then(counted).then(withClients),
      list('reasons'),
      kindNames(),
      core.settings.get(),
    ]);
    const { ids, prompt } = synthesisPrompt(matching(rows, filters), reasons, kinds);
    if (!ids.length) throw new Error('Aucun refus avec ces filtres.');
    const answer = await core.ai.extract({
      system: withInstructions(SYNTHESIS_SYSTEM, settings.synthesis),
      prompt,
      schema: SYNTHESIS_SCHEMA,
      business: true,
    });
    await change('syntheses', id, {
      content: normalizeSynthesis(answer, ids),
      count: ids.length,
      madeAt: new Date().toISOString(),
      startedAt: null,
    });
  } catch (error) {
    await change('syntheses', id, { startedAt: null, failure: error.message });
  }
  await tell();
});

/* ---- Revenir vers quelqu'un -------------------------------------------------------------------------------------------------- */
/** Un e-mail qui repart de ce qu'il avait dit et annonce ce qui a changé. Il remplace le brouillon d'avant. */
action('write', async ({ refusalId, reasonId }) => {
  await onlyAdmin();
  const [refusal, reason] = await Promise.all([
    core.data.get({ collection: 'refusals', id: refusalId }),
    core.data.get({ collection: 'reasons', id: reasonId }),
  ]);
  const { clientId } = refusal;
  if (!reason.solutionAvailable || !reason.solutionText?.trim())
    throw new Error('Écris d’abord ta réponse à cette raison.');
  const [prospect] = await core.clients.list({ ids: [clientId], prospects: true });
  if (!prospect) throw new Error('Ce client ne veut plus être contacté.');
  const [client, settings] = await Promise.all([
    core.clients.get({ id: clientId }),
    core.settings.get(),
  ]);
  const mail = normalizeRecontact(
    await core.ai.extract({
      system: withInstructions(RECONTACT_SYSTEM, settings.recontact),
      prompt: recontactPrompt(client, refusal, reason),
      schema: RECONTACT_SCHEMA,
      business: true,
      clientId,
    }),
  );
  const draft = (await list('recontacts', { clientId, where: { reasonId } })).find(
    ({ sentAt }) => !sentAt,
  );
  const data = { clientId, refusalId, reasonId, ...mail, sentAt: null };
  return draft
    ? change('recontacts', draft.id, data)
    : core.data.create({ collection: 'recontacts', data });
});
/** Il vient de recevoir un e-mail : plus besoin de lui proposer celui qui attendait */
on('email.sent', async ({ clientId }) => {
  for (const { id, sentAt } of await list('recontacts', { clientId }))
    if (!sentAt) await change('recontacts', id, { sentAt: new Date().toISOString() });
});

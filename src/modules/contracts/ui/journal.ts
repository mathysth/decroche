/** Ce que le journal dit des contrats. Pur, testé dans journal.spec.ts. */
import { type ModuleJournal, type QuoteClient, tr } from '../../../sdk/ui';

export const journal: ModuleJournal = {
  actions: {
    'contract.saved': tr('Contrat enregistré'),
    'contract.finalized': tr('Contrat validé'),
    'contract.accepted': tr('Contrat accepté par le client'),
    'contract.signed': tr('Contrat signé ajouté'),
  },
  fields: {
    contractTitle: { label: tr('Titre du contrat') },
    contractStartsOn: { label: tr('Début du contrat') },
    contractMonths: {
      label: tr('Engagement'),
      text: (value) => tr('{count} mois', { count: Number(value) }),
    },
    contractFirstRecurringOn: { label: tr('Première échéance') },
    contractBalanceOn: { label: tr('Date du solde') },
    contractServices: { label: tr('Prestations du contrat') },
    contractProviderTerms: { label: tr('Tes engagements') },
    contractClientTerms: { label: tr('Engagements du client') },
    contractEndTerms: { label: tr('Fin du contrat') },
    contractClient: {
      label: tr('Client du contrat'),
      text: (value) => {
        const { name, address, email, siret } = value as QuoteClient;
        return [name, address, email, siret].filter(Boolean).join('\n');
      },
    },
    contractLines: { label: tr('Montants du contrat'), like: 'lines' },
    contractDepositPercent: { label: tr('Acompte du contrat'), like: 'depositPercent' },
    contractFinalizedAt: { label: tr('Contrat validé') },
    contractAcceptedOn: { label: tr('Contrat accepté') },
    contractSignedAt: { label: tr('Contrat signé') },
  },
  note: ({ marks }) => (marks.underContract ? tr('Déjà sous contrat.') : null),
};

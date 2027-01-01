/**
 * The words printed in a contract, in both languages. They are not in `locales/`: a contract keeps the language it was written
 * in, whoever reads it.
 */
const en = {
  title: 'Service agreement',
  draft: 'Service agreement, draft',
  provider: 'Provider',
  client: 'Client',
  siret: 'Company number',
  term: 'Term',
  starts: (day) => `Starts on ${day}.`,
  commitment: (months, day) =>
    `Commitment of ${months} ${months === 1 ? 'month' : 'months'}, until ${day} (not included).`,
  quote: (number) => `Reference quote ${number}.`,
  services: 'Services',
  prices: 'Price and payments',
  per: { once: '', monthly: ' per month', yearly: ' per year' },
  deposit: (amount, day) => `Deposit of ${amount} on ${day}.`,
  balance: (amount, day) => `Balance of ${amount} on ${day}.`,
  once: (amount, day) => `Single payment of ${amount} on ${day}.`,
  monthly: (amount, day) => `${amount} every month from ${day}.`,
  yearly: (amount, day) => `${amount} every year from ${day}.`,
  providerTerms: 'Provider’s terms',
  clientTerms: 'Client’s terms',
  endTerms: 'End, renewal and termination',
  providerSigns: 'Date and signature of the provider',
  clientSigns: 'Date and signature of the client',
};
const fr = {
  title: 'Contrat de prestation',
  draft: 'Contrat de prestation, brouillon',
  provider: 'Prestataire',
  client: 'Client',
  siret: 'SIRET',
  term: 'Durée',
  starts: (day) => `Début le ${day}.`,
  commitment: (months, day) => `Engagement de ${months} mois, jusqu’au ${day} exclu.`,
  quote: (number) => `Devis de référence ${number}.`,
  services: 'Prestations',
  prices: 'Prix et échéances',
  per: { once: '', monthly: ' par mois', yearly: ' par an' },
  deposit: (amount, day) => `Acompte de ${amount} le ${day}.`,
  balance: (amount, day) => `Solde de ${amount} le ${day}.`,
  once: (amount, day) => `Paiement unique de ${amount} le ${day}.`,
  monthly: (amount, day) => `${amount} chaque mois à partir du ${day}.`,
  yearly: (amount, day) => `${amount} chaque année à partir du ${day}.`,
  providerTerms: 'Conditions du prestataire',
  clientTerms: 'Conditions du client',
  endTerms: 'Fin, renouvellement et résiliation',
  providerSigns: 'Date et signature du prestataire',
  clientSigns: 'Date et signature du client',
};

/** Contracts written before there was a choice have no language: they are in French */
export const wordsOf = ({ language }) => (language === 'en' ? en : fr);
export const tagOf = ({ language }) => (language === 'en' ? 'en-GB' : 'fr-FR');

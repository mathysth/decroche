/** Interface texts of this module */
export const en: Record<string, string> = {
  Dépenses: 'Expenses',
  'Coût mensuel et sorties prévues': 'Monthly costs and expected expenses',
  'Modifier la dépense': 'Edit expense',
  'Ajouter une dépense': 'Add an expense',
  'Nom de la dépense': 'Expense name',
  Fréquence: 'Frequency',
  'Date de la dépense': 'Expense date',
  'Fin de la dépense (facultative)': 'Expense end date (optional)',
  'Inclure dans les totaux': 'Include in totals',
  'Coût récurrent moyen par mois': 'Average recurring cost per month',
  'Les frais annuels sont répartis sur douze mois.':
    'Annual expenses are spread across twelve months.',
  'Sorties prévues pour le mois': 'Expected outgoings this month',
  '{recurring} récurrents · {once} ponctuels': '{recurring} recurring · {once} one-off',
  'Aucune dépense enregistrée': 'No expenses recorded',
  'Dans les totaux': 'In totals',
  'Sorties mois par mois': 'Outgoings month by month',
  '{month} : {amount} prévus': '{month}: {amount} expected',
  '{month} : {amount}': '{month}: {amount}',
  'Sorties du mois': 'Outgoings this month',
  '{amount} de plus qu’en {month}.': '{amount} more than in {month}.',
  '{amount} de moins qu’en {month}.': '{amount} less than in {month}.',
  'Autant qu’en {month}.': 'Same as in {month}.',
  'En plus : {names}.': 'New: {names}.',
  'En moins : {names}.': 'Gone: {names}.',
  'Fin le {day}': 'Ends {day}',
  'Arrêtée le {day}': 'Stopped {day}',
  'Commence le {day}': 'Starts {day}',
  'Prochaine échéance le {day}': 'Next payment {day}',
  'Rien à payer ce mois-là.': 'Nothing to pay that month.',
  'Pas comptées ce mois-là': 'Not counted that month',
  'Arrêter {name} ?': 'Stop {name}?',
  'Dernier jour': 'Last day',
  'Elle reste comptée dans les mois passés. Après cette date, plus rien n’est compté.':
    'It still counts in past months. Nothing is counted after this date.',
  'Elle disparaîtra de son mois.': 'It will disappear from its month.',
  'Elle disparaîtra de tous les mois, même passés. Pour garder l’historique, choisis plutôt « Arrêter ».':
    'It will disappear from every month, including past ones. To keep the history, choose “Stop” instead.',
  'Première échéance': 'First payment date',
};

/** Texts of the manifest and messages sent by the server */
export const enServer: Record<string, string> = {
  Dépenses: 'Expenses',
  'Ce que l’entreprise paie, mois par mois : abonnements, frais annuels et achats.':
    'What the company pays, month by month: subscriptions, yearly fees and purchases.',
};

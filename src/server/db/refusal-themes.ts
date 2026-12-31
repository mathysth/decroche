/**
 * Thèmes de départ des raisons de refus, insérés par la migration 14. Ensuite, la liste se gère depuis la
 * page « Refus » (renommer, accepter ou fusionner les thèmes proposés par l'IA). Aucune dépendance : la migration
 * l'importe.
 */
export interface SeedTheme {
  slug: string;
  label: string;
  description: string;
}

export const SEED_THEMES: readonly SeedTheme[] = [
  {
    slug: 'already_equipped',
    label: 'Déjà équipé d’un autre outil',
    description:
      'Utilise déjà un logiciel de réservation, un agenda partagé ou une plateforme (y compris un outil maison) et ne veut pas changer.',
  },
  {
    slug: 'no_online_booking',
    label: 'Ne veut pas de réservation en ligne',
    description:
      'Préfère valider chaque réservation lui-même, veut connaître ses clients avant, ou refuse le principe de la réservation en libre-service.',
  },
  {
    slug: 'online_payment_or_fees',
    label: 'Paiement en ligne ou commission',
    description:
      'Refuse le paiement en ligne, Stripe, les frais bancaires ou le principe d’une commission sur les réservations.',
  },
  {
    slug: 'price',
    label: 'Prix, budget',
    description: 'Trouve l’offre trop chère, n’a pas de budget, ne veut pas d’abonnement.',
  },
  {
    slug: 'too_small',
    label: 'Trop petit, peu de volume',
    description:
      'Trop peu de réservations, une seule salle, activité d’appoint : l’outil ne lui semble pas utile.',
  },
  {
    slug: 'phone_habits',
    label: 'Habitudes : téléphone, bouche-à-oreille',
    description:
      'Ses clients réservent par téléphone, SMS, réseaux sociaux ou en passant ; ce sont des habitués et ça marche comme ça.',
  },
  {
    slug: 'not_decision_maker',
    label: 'Pas le décideur',
    description:
      'La personne jointe ne décide pas (salarié, associé absent, mairie, association, propriétaire).',
  },
  {
    slug: 'closing_or_changing',
    label: 'Fermeture ou changement d’activité',
    description: 'Ferme, vend, déménage, arrête la location des salles ou change d’activité.',
  },
  {
    slug: 'bad_timing',
    label: 'Pas le moment',
    description:
      'Pas le temps, période chargée, travaux, rappeler plus tard : le refus porte sur le moment, pas sur l’outil.',
  },
  {
    slug: 'other',
    label: 'Autre',
    description: 'Raison qui n’entre dans aucun autre thème, ou note trop vague pour la classer.',
  },
];

export const OTHER_THEME_SLUG = 'other';

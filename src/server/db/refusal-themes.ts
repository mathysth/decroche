/**
 * Starting themes for refusal reasons, inserted by migration 14. After that, the list is managed from the “Refusals”
 * page (rename, accept or merge the themes proposed by the AI). No dependencies: the migration imports it.
 */
export interface SeedTheme {
  slug: string;
  label: string;
  description: string;
}

export const SEED_THEMES: readonly SeedTheme[] = [
  {
    slug: 'already_equipped',
    label: 'Already uses another tool',
    description:
      'Already uses booking software, a shared calendar or a platform (including a homemade tool) and doesn’t want to change.',
  },
  {
    slug: 'no_online_booking',
    label: 'Doesn’t want online booking',
    description:
      'Prefers to approve each booking themselves, wants to know their customers first, or rejects the idea of self-service booking.',
  },
  {
    slug: 'online_payment_or_fees',
    label: 'Online payment or commission',
    description:
      'Rejects online payment, Stripe, bank fees or the idea of a commission on bookings.',
  },
  {
    slug: 'price',
    label: 'Price, budget',
    description: 'Finds the offer too expensive, has no budget, doesn’t want a subscription.',
  },
  {
    slug: 'too_small',
    label: 'Too small, low volume',
    description:
      'Too few bookings, only one room, a side activity: the tool doesn’t seem useful to them.',
  },
  {
    slug: 'phone_habits',
    label: 'Habits: phone, word of mouth',
    description:
      'Their customers book by phone, text, social media or by dropping in; they are regulars and it works that way.',
  },
  {
    slug: 'not_decision_maker',
    label: 'Not the decision-maker',
    description:
      'The person reached doesn’t decide (employee, absent partner, town hall, association, owner).',
  },
  {
    slug: 'closing_or_changing',
    label: 'Closing or changing activity',
    description:
      'Is closing, selling, moving, no longer renting out the rooms or changing business.',
  },
  {
    slug: 'bad_timing',
    label: 'Not the right time',
    description:
      'No time, busy period, building work, call back later: the refusal is about the timing, not the tool.',
  },
  {
    slug: 'other',
    label: 'Other',
    description: 'A reason that fits no other theme, or a note too vague to classify.',
  },
];

export const OTHER_THEME_SLUG = 'other';

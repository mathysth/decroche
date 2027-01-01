/**
 * “My business”: what you sell and to whom. Added to the AI's texts, so the tool serves any trade without touching the
 * code. A module that brings its own texts takes precedence.
 */
export const BUSINESS_FIELDS = ['company', 'offer', 'goodFit', 'badFit', 'signature'] as const;
export type BusinessField = (typeof BUSINESS_FIELDS)[number];
export type BusinessProfile = Record<BusinessField, string>;

export const BUSINESS_MAX: Record<BusinessField, number> = {
  company: 120,
  offer: 3_000,
  goodFit: 2_000,
  badFit: 2_000,
  signature: 120,
};

export const EMPTY_BUSINESS: BusinessProfile = {
  company: '',
  offer: '',
  goodFit: '',
  badFit: '',
  signature: '',
};

export interface BusinessProfileResponse {
  profile: BusinessProfile;
  /** Enabled modules that write these texts themselves: this profile is not added to them */
  writtenBy: { id: string; name: string }[];
}

const TITLES: Record<'fr' | 'en', { block: string; fields: Record<BusinessField, string> }> = {
  fr: {
    block: '## Activité de l’utilisateur',
    fields: {
      company: 'Entreprise',
      offer: 'Ce qu’elle vend, et les seuls faits à avancer',
      goodFit: 'Bons clients',
      badFit: 'À écarter',
      signature: 'Signature des e-mails',
    },
  },
  en: {
    block: "## User's business",
    fields: {
      company: 'Company',
      offer: 'What it sells, and the only facts you may state',
      goodFit: 'Good fit',
      badFit: 'Out of scope',
      signature: 'E-mail signature',
    },
  },
};

/** Block added to the base texts; empty as long as nothing is filled in */
export function businessBlock(profile: BusinessProfile, language: 'fr' | 'en'): string {
  const { block, fields } = TITLES[language];
  const lines = BUSINESS_FIELDS.filter((field) => profile[field].trim()).map(
    (field) => `- ${fields[field]} : ${profile[field].trim()}`,
  );
  return lines.length ? `${block}\n\n${lines.join('\n')}` : '';
}

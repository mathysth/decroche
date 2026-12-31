/**
 * « Mon activité » : ce que tu vends et à qui. Ajouté aux textes de l'IA, pour que l'outil serve à n'importe quel
 * métier sans toucher au code. Un module qui apporte ses propres textes passe devant.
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
  /** Modules allumés qui écrivent eux-mêmes ces textes : ce profil n'y est pas ajouté */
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

/** Bloc ajouté aux textes de base ; vide tant que rien n'est rempli */
export function businessBlock(profile: BusinessProfile, language: 'fr' | 'en'): string {
  const { block, fields } = TITLES[language];
  const lines = BUSINESS_FIELDS.filter((field) => profile[field].trim()).map(
    (field) => `- ${fields[field]} : ${profile[field].trim()}`,
  );
  return lines.length ? `${block}\n\n${lines.join('\n')}` : '';
}

/** Profil « Mon activité », gardé en JSON dans les réglages */
import { z } from 'zod';

import {
  BUSINESS_FIELDS,
  BUSINESS_MAX,
  EMPTY_BUSINESS,
  type BusinessProfile,
} from '../../../shared/business-profile.js';
import { readSetting, writeSetting } from '../../db/settings.js';

const KEY = 'businessProfile';

export const BusinessProfileSchema = z.object(
  Object.fromEntries(
    BUSINESS_FIELDS.map((field) => [field, z.string().trim().max(BUSINESS_MAX[field])]),
  ) as Record<(typeof BUSINESS_FIELDS)[number], z.ZodString>,
);

export function businessProfile(): BusinessProfile {
  try {
    const parsed = BusinessProfileSchema.partial().safeParse(JSON.parse(readSetting(KEY) ?? '{}'));
    return { ...EMPTY_BUSINESS, ...(parsed.success ? parsed.data : {}) };
  } catch {
    return EMPTY_BUSINESS;
  }
}

export function saveBusinessProfile(profile: BusinessProfile): void {
  const empty = BUSINESS_FIELDS.every((field) => !profile[field]);
  writeSetting(KEY, empty ? null : JSON.stringify(profile));
}

/** Countries and currencies known to the tool: phone numbers, amounts, addresses. */

/** Supported currencies (ISO 4217, lowercase) */
export const CURRENCIES = ['eur', 'chf', 'cad', 'usd'] as const;
export type Currency = (typeof CURRENCIES)[number];
export const DEFAULT_CURRENCY: Currency = 'eur';

export function isCurrency(value: unknown): value is Currency {
  return typeof value === 'string' && (CURRENCIES as readonly string[]).includes(value);
}

/** Currency of a saved amount: its own, otherwise the euro */
export function currencyOrDefault(value: unknown): Currency {
  return isCurrency(value) ? value : DEFAULT_CURRENCY;
}

/** Supported countries (ISO 3166-1 alpha-2) */
export const COUNTRY_CODES = ['FR', 'CH', 'CA', 'US'] as const;
export type CountryCode = (typeof COUNTRY_CODES)[number];
export const DEFAULT_COUNTRY: CountryCode = 'FR';

export interface CountryInfo {
  code: CountryCode;
  currency: Currency;
  /** Phone dialling code (“+33”) */
  callingCode: string;
  /** IANA time zone suggested by default */
  defaultTimezone: string;
}

export const COUNTRIES: Record<CountryCode, CountryInfo> = {
  FR: { code: 'FR', currency: 'eur', callingCode: '+33', defaultTimezone: 'Europe/Paris' },
  CH: { code: 'CH', currency: 'chf', callingCode: '+41', defaultTimezone: 'Europe/Zurich' },
  CA: { code: 'CA', currency: 'cad', callingCode: '+1', defaultTimezone: 'America/Toronto' },
  US: { code: 'US', currency: 'usd', callingCode: '+1', defaultTimezone: 'America/New_York' },
};

export function isCountryCode(value: unknown): value is CountryCode {
  return typeof value === 'string' && (COUNTRY_CODES as readonly string[]).includes(value);
}

/** Known country, otherwise France */
export function countryOrDefault(value: unknown): CountryCode {
  return isCountryCode(value) ? value : DEFAULT_COUNTRY;
}

export function currencyForCountry(country: CountryCode): Currency {
  return COUNTRIES[country].currency;
}

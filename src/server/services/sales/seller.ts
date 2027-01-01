/** Issuer of the quotes, kept in the settings. A module can suggest starting values. */
import type { QuoteSeller } from '../../../shared/sales.js';
import { readSetting, writeSetting } from '../../db/settings.js';
import { moduleDefaults } from '../../modules/registry.js';
import { BadRequestError } from '../../routes/http.js';

const KEY = 'quote_seller';

const EMPTY_SELLER: QuoteSeller = {
  name: '',
  legalForm: '',
  address: '',
  siret: '',
  email: '',
  phone: '',
  vatNote: '',
};

export function quoteSeller(): QuoteSeller {
  const saved = readSetting(KEY);
  return {
    ...EMPTY_SELLER,
    ...moduleDefaults().seller,
    ...(saved ? (JSON.parse(saved) as QuoteSeller) : {}),
  };
}

export const saveQuoteSeller = (seller: QuoteSeller): void =>
  writeSetting(KEY, JSON.stringify(seller));

/** For a document to be sent: the address is required on it */
export function sellerForQuote(): QuoteSeller {
  const seller = quoteSeller();
  if (!seller.address)
    throw new BadRequestError('Renseigne d’abord ton adresse dans « Mes coordonnées ».');
  return seller;
}

/** Émetteur des devis, gardé dans les réglages. Un module peut proposer des valeurs de départ. */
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

/** Pour un document à envoyer : l'adresse y est obligatoire */
export function sellerForQuote(): QuoteSeller {
  const seller = quoteSeller();
  if (!seller.address)
    throw new BadRequestError('Renseigne d’abord ton adresse dans « Mes coordonnées ».');
  return seller;
}

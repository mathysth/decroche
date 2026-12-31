import { z } from 'zod';

import type { CompanyInfo } from '../../shared/company.js';
import { isLuhnValid, normalizeSiret } from '../../shared/normalize.js';
import { readCompany } from '../services/company/index.js';
import { BadRequestError, parseBody } from './http.js';

/** Entreprise du SIRET ou SIREN envoyé (`{ number }`), pour un concurrent ou un prospect */
export async function companyByNumber(payload: unknown): Promise<CompanyInfo> {
  const body = parseBody(z.object({ number: z.string().max(40) }), payload);
  const number = normalizeSiret(body.number);
  if (!number || !isLuhnValid(number))
    throw new BadRequestError('Numéro invalide : un SIRET a 14 chiffres, un SIREN 9.');
  const company = await readCompany(number.slice(0, 9));
  if (!company) throw new BadRequestError('Ce numéro est introuvable au registre.');
  return company;
}

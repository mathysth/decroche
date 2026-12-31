/** Champs communs aux ventes, aux devis et aux documents que les modules y ajoutent */
import { z } from 'zod';

import { STATS_TIME_ZONE } from '../../shared/zoned.js';
import { dayKey } from '../services/outbox/schedule.js';

export const today = () => dayKey(new Date(), STATS_TIME_ZONE);
export const Day = z.iso.date('Date invalide');
export const OptionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => value || null);

export const QuoteClientBody = z.object({
  name: z.string().trim().min(1, 'Indique le nom du client.').max(200),
  address: OptionalText(500),
  email: OptionalText(200),
  siret: OptionalText(40),
});

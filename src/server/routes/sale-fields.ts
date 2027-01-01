/** Fields common to sales, quotes and the documents that modules add to them */
import { z } from 'zod';

import { STATS_TIME_ZONE } from '../../shared/zoned.js';
import { dayKey } from '../services/outbox/schedule.js';

export const today = () => dayKey(new Date(), STATS_TIME_ZONE);
export const Day = z.iso.date('Invalid date');
export const OptionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => value || null);

export const QuoteClientBody = z.object({
  name: z.string().trim().min(1, 'Enter the client’s name.').max(200),
  address: OptionalText(500),
  email: OptionalText(200),
  siret: OptionalText(40),
});

import { Router } from 'express';
import { z } from 'zod';

import { JOURNEYS } from '../../shared/outbox.js';
import type { ImportRow } from '../../shared/types.js';
import { csvToImportRows, urlsToImportRows } from '../../shared/csv.js';
import { importRows } from '../services/leads/import.js';
import { parseBody } from './http.js';

export const importsRouter = Router();

const cell = (max: number) => z.string().max(max).nullable().optional();

const RowSchema = z.object({
  name: cell(200),
  website: cell(500),
  email: cell(300),
  phone: cell(60),
  city: cell(200),
  notes: cell(5000),
});

const MAX_ROWS = 5000;

/** Parcours des prospects importés */
const JourneyField = z.enum(JOURNEYS).default('call_first');

importsRouter.post('/rows', (req, res) => {
  const body = parseBody(
    z.object({
      rows: z.array(RowSchema).min(1).max(MAX_ROWS),
      autoCollect: z.boolean().default(true),
      journey: JourneyField,
    }),
    req.body,
  );
  res.json(importRows(body.rows, 'manuel', body.autoCollect, body.journey));
});

importsRouter.post('/csv', (req, res) => {
  const body = parseBody(
    z.object({
      text: z.string().min(1).max(10_000_000),
      autoCollect: z.boolean().default(true),
      fileName: z.string().max(200).optional(),
      journey: JourneyField,
    }),
    req.body,
  );
  const { rows, mapping, separator } = csvToImportRows(body.text);
  const limits: Record<keyof ImportRow, number> = {
    name: 200,
    website: 500,
    email: 300,
    phone: 60,
    city: 200,
    notes: 5000,
  };
  const validRows = rows.slice(0, MAX_ROWS).map((row) => {
    const clipped: ImportRow = {};
    for (const [field, value] of Object.entries(row) as [
      keyof ImportRow,
      string | null | undefined,
    ][]) {
      clipped[field] = value ? value.slice(0, limits[field]) : null;
    }
    return clipped;
  });
  res.json({
    mapping,
    separator,
    report: importRows(
      validRows,
      `csv${body.fileName ? ` ${body.fileName}` : ''}`,
      body.autoCollect,
      body.journey,
    ),
  });
});

importsRouter.post('/urls', (req, res) => {
  const body = parseBody(
    z.object({
      text: z.string().min(1).max(1_000_000),
      autoCollect: z.boolean().default(true),
      journey: JourneyField,
    }),
    req.body,
  );
  res.json(
    importRows(
      urlsToImportRows(body.text).slice(0, MAX_ROWS),
      'urls',
      body.autoCollect,
      body.journey,
    ),
  );
});

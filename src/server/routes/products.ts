/** Products: every account reads them to link them to its leads, the admin manages them */
import { Router } from 'express';
import { z } from 'zod';

import { BILLINGS, PRODUCT_FIELD_TYPES } from '../../shared/sales.js';
import { createProduct, listProducts, setProductArchived, updateProduct } from '../db/products.js';
import { requireAdmin } from '../services/accounts/access.js';
import { parseBody, parseId } from './http.js';

export const productsRouter = Router();

const Price = z.number().int().min(0).max(100_000_000).nullable();
const ProductBody = z
  .object({
    name: z.string().trim().min(1, 'Give the product a name.').max(200),
    description: z
      .string()
      .trim()
      .max(2000)
      .nullable()
      .transform((value) => value || null),
    priceMinCents: Price,
    priceMaxCents: Price,
    billing: z.enum(BILLINGS),
    fields: z
      .array(
        z.object({
          id: z.string().max(100).optional(),
          label: z.string().trim().min(1, 'Give each field a name.').max(100),
          type: z.enum(PRODUCT_FIELD_TYPES),
        }),
      )
      .max(20),
  })
  .refine(
    ({ priceMinCents: min, priceMaxCents: max }) => max === null || (min !== null && max > min),
    'The highest price has to be above the lowest one.',
  );

productsRouter.get('/', (_req, res) => {
  res.json(listProducts());
});

productsRouter.post('/', requireAdmin, (req, res) => {
  const id = createProduct(parseBody(ProductBody, req.body));
  res.json({ products: listProducts(), id });
});

productsRouter.put('/:id', requireAdmin, (req, res) => {
  const id = parseId(req.params.id);
  updateProduct(id, parseBody(ProductBody, req.body));
  res.json({ products: listProducts(), id });
});

productsRouter.put('/:id/archived', requireAdmin, (req, res) => {
  const id = parseId(req.params.id);
  setProductArchived(id, parseBody(z.object({ archived: z.boolean() }), req.body).archived);
  res.json({ products: listProducts(), id });
});

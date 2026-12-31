import {
  createRouter,
  requireAdmin,
  z,
  db,
  NotFoundError,
  parseBody,
  parseId,
} from '../../../sdk/server.js';

import { EXPENSE_FREQUENCIES, type Expense, type ExpenseInput } from '../shared/expenses.js';

export const routes = createRouter();
routes.use(requireAdmin);

const ExpenseBody = z
  .object({
    name: z.string().trim().min(1).max(160),
    amountCents: z.number().int().min(1).max(999_999_999),
    frequency: z.enum(EXPENSE_FREQUENCIES),
    startsOn: z.iso.date(),
    endsOn: z.iso.date().nullable(),
    included: z.boolean(),
  })
  .refine(
    ({ startsOn, endsOn, frequency }) => !endsOn || (frequency !== 'once' && endsOn >= startsOn),
    { message: 'La date de fin doit être à partir de la première échéance.', path: ['endsOn'] },
  );

type Row = Omit<Expense, 'included'> & { included: number };
const select = `SELECT id, name, amount_cents AS amountCents, frequency,
  starts_on AS startsOn, ends_on AS endsOn, included FROM business_expenses`;
const toExpense = ({ included, ...row }: Row): Expense => ({ ...row, included: included === 1 });

function getExpense(id: number): Expense {
  const row = db().prepare(`${select} WHERE id = ?`).get(id) as Row | undefined;
  if (!row) throw new NotFoundError('Dépense introuvable');
  return toExpense(row);
}

const fields = ({ name, amountCents, frequency, startsOn, endsOn, included }: ExpenseInput) =>
  [name, amountCents, frequency, startsOn, endsOn, Number(included)] as const;

routes.get('/', (_req, res) => {
  const rows = db().prepare(`${select} ORDER BY starts_on DESC, id DESC`).all() as unknown as Row[];
  res.json(rows.map(toExpense));
});

routes.post('/', (req, res) => {
  const values = fields(parseBody(ExpenseBody, req.body));
  const inserted = db()
    .prepare(
      `INSERT INTO business_expenses
    (name, amount_cents, frequency, starts_on, ends_on, included) VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(...values);
  res.status(201).json(getExpense(Number(inserted.lastInsertRowid)));
});

routes.put('/:id', (req, res) => {
  const id = parseId(req.params.id);
  const values = fields(parseBody(ExpenseBody, req.body));
  db()
    .prepare(
      `UPDATE business_expenses SET
    name = ?, amount_cents = ?, frequency = ?, starts_on = ?, ends_on = ?, included = ? WHERE id = ?`,
    )
    .run(...values, id);
  res.json(getExpense(id));
});

routes.patch('/:id', (req, res) => {
  const id = parseId(req.params.id);
  const { included } = parseBody(z.object({ included: z.boolean() }), req.body);
  db().prepare('UPDATE business_expenses SET included = ? WHERE id = ?').run(Number(included), id);
  res.json(getExpense(id));
});

routes.delete('/:id', (req, res) => {
  const id = parseId(req.params.id);
  const result = db().prepare('DELETE FROM business_expenses WHERE id = ?').run(id);
  if (!result.changes) throw new NotFoundError('Dépense introuvable');
  res.json({ ok: true });
});

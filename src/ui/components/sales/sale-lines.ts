import { priceSaleLines } from '../../../shared/sale-pricing';
import { lineTotals, parseEuros, type SaleDiscount, type SaleLine } from '../../../shared/sales';
import { eurosInput } from '../../sales';

let nextKey = 1;

export interface DiscountDraft {
  type: 'percent' | 'amount';
  value: string;
  label: string;
  description: string;
}

export function discountDraft(rule?: SaleDiscount | null): DiscountDraft | null {
  return rule
    ? {
        type: rule.type,
        value: !rule.value
          ? ''
          : rule.type === 'percent'
            ? String(rule.value)
            : eurosInput(rule.value),
        label: rule.label ?? '',
        description: rule.description ?? '',
      }
    : null;
}

function readDiscount(draft: DiscountDraft | null): SaleDiscount | null | false {
  if (!draft) return null;
  const label = draft.label.trim() || null;
  const description = draft.description.trim() || null;
  const text = draft.value.trim();
  if (!text)
    return label || description ? { type: draft.type, value: 0, label, description } : null;
  const percent = text.replace(/\s*%$/, '');
  const value =
    draft.type === 'percent'
      ? /^\d{1,3}$/.test(percent)
        ? Number(percent)
        : null
      : parseEuros(text);
  if (
    value === null ||
    value > (draft.type === 'percent' ? 100 : 100_000_000) ||
    (!value && !label && !description)
  )
    return false;
  return { type: draft.type, value, label, description };
}

export const invalidDiscount = (draft: DiscountDraft) => readDiscount(draft) === false;

export function lineDraft(line: Omit<SaleLine, 'amountCents'> & { amountCents: number | null }) {
  const amount = line.price?.grossCents ?? line.amountCents;
  return {
    key: nextKey++,
    productId: line.productId,
    label: line.label,
    description: line.description ?? '',
    described: !!line.description,
    amount: amount === null ? '' : eurosInput(amount),
    billing: line.billing,
    discount: discountDraft(line.price?.discount),
  };
}

export type LineDraft = ReturnType<typeof lineDraft>;

export const readTotalDiscount = (lines: SaleLine[]) =>
  discountDraft(lines.find(({ price }) => price?.totalDiscount)?.price?.totalDiscount);

function toLine(line: LineDraft, complete: boolean, total: SaleDiscount | null): SaleLine | null {
  const amount = parseEuros(line.amount);
  const discount = readDiscount(line.discount);
  const label = line.label.trim();
  if (complete && (!label || amount === null || amount > 100_000_000 || discount === false))
    return null;
  const grossCents = amount ?? 0;
  return {
    productId: line.productId,
    label,
    description: line.description.trim() || null,
    amountCents: grossCents,
    billing: line.billing,
    ...(discount || total
      ? {
          price: {
            grossCents,
            discount: discount || null,
            totalDiscount: total,
            totalShareCents: 0,
          },
        }
      : {}),
  };
}

function priced(
  drafts: LineDraft[],
  total: DiscountDraft | null,
  complete: boolean,
): SaleLine[] | null {
  const rule = readDiscount(total);
  const once = drafts.findIndex(({ billing }) => billing === 'once');
  if (rule === false || (rule && once === -1)) return null;
  const lines = drafts.map((draft, index) => toLine(draft, complete, index === once ? rule : null));
  if (lines.some((line) => !line)) return null;
  return priceSaleLines(lines.filter((line): line is SaleLine => !!line));
}

export function readSaleLines(
  drafts: LineDraft[],
  total: DiscountDraft | null = null,
): SaleLine[] | null {
  if (!drafts.length || drafts.length > 20) return null;
  return priced(drafts, total, true);
}

export const draftTotals = (drafts: LineDraft[], total: DiscountDraft | null = null) =>
  lineTotals(
    priced(drafts, total, false) ?? drafts.flatMap((draft) => toLine(draft, false, null) ?? []),
  );

export const readDeposit = (value: string): number | null =>
  /^\d{1,3}$/.test(value.trim()) && Number(value) <= 100 ? Number(value) : null;

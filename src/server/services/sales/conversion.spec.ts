import { describe, expect, it } from 'vitest';

import type { LeadStatus } from '../../../shared/types.js';
import { getLeadRow, insertLead, updateLead } from '../../db/leads.js';
import { addPayment, createSale, deletePayment, getSale } from '../../db/sales.js';
import { statusFor } from '../../db/statuses.js';
import { convertPayer, revertUnpaid } from './conversion.js';

const statusOf = (leadId: number) => getLeadRow(leadId).status;

/** One client, their payments */
function client(status: LeadStatus, payments = 1) {
  const leadId = insertLead({
    name: 'Studio',
    website: null,
    email: null,
    phone: null,
    city: null,
    notes: null,
    source: 'test',
  });
  updateLead(leadId, { status: statusFor(status) });
  const saleId = createSale(leadId, 'Studio', {
    status: 'sold',
    soldOn: '2026-12-22',
    depositPercent: 50,
    lines: [
      { productId: 2, label: 'Website', description: null, amountCents: 49_000, billing: 'once' },
    ],
    notes: null,
  });
  for (let n = 0; n < payments; n++) {
    addPayment(saleId, { amountCents: 1_000, recurring: false, paidOn: '2026-12-23', note: null });
    convertPayer(leadId);
  }
  const removePayment = () => {
    deletePayment(saleId, getSale(saleId, null).payments[0]!.id);
    revertUnpaid(leadId);
  };
  return { leadId, removePayment };
}

describe('client converted', () => {
  it('becomes one on the first payment, and stays one as long as a payment remains', () => {
    const { leadId, removePayment } = client('interested', 2);
    expect(statusOf(leadId)).toBe('converted');
    removePayment();
    expect(statusOf(leadId)).toBe('converted');
    removePayment();
    expect(statusOf(leadId)).toBe('interested');
  });

  it('keeps the status chosen since then, even with no payment', () => {
    const { leadId, removePayment } = client('interested');
    updateLead(leadId, { status: statusFor('not_interested') });
    removePayment();
    expect(statusOf(leadId)).toBe('not_interested');
  });

  it('leaves “Do not contact” alone', () => {
    expect(statusOf(client('do_not_contact').leadId)).toBe('do_not_contact');
  });
});

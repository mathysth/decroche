import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'prospector-conversion-'));
});

import type { LeadStatus } from '../../../shared/types.js';
import { getLeadRow, insertLead, updateLead } from '../../db/leads.js';
import { addPayment, createSale, deletePayment, getSale } from '../../db/sales.js';
import { statusFor } from '../../db/statuses.js';
import { convertPayer, revertUnpaid } from './conversion.js';

const statusOf = (leadId: number) => getLeadRow(leadId).status;

/** Un client, ses paiements */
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
      { productId: 2, label: 'Site', description: null, amountCents: 49_000, billing: 'once' },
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

describe('client converti', () => {
  it('le devient au premier paiement, et le reste tant qu’il en a un', () => {
    const { leadId, removePayment } = client('interesse', 2);
    expect(statusOf(leadId)).toBe('converti');
    removePayment();
    expect(statusOf(leadId)).toBe('converti');
    removePayment();
    expect(statusOf(leadId)).toBe('interesse');
  });

  it('garde le statut choisi depuis, même sans paiement', () => {
    const { leadId, removePayment } = client('interesse');
    updateLead(leadId, { status: statusFor('pas_interesse') });
    removePayment();
    expect(statusOf(leadId)).toBe('pas_interesse');
  });

  it('ne touche pas à « Ne plus contacter »', () => {
    expect(statusOf(client('ne_plus_contacter').leadId)).toBe('ne_plus_contacter');
  });
});

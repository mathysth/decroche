/** CSV export of a lead list: those displayed with the filters, in the same order */
import { count, eq } from 'drizzle-orm';

import { formatPhone } from '../../shared/phones.js';
import { salesPlanText, salesPlanValuesText } from '../../shared/sales.js';
import { db } from '../db/index.js';
import { getLeadRow, leadEmails, leadRecord, toSummary } from '../db/leads.js';
import { listProducts } from '../db/products.js';
import { callLogs } from '../db/schema/index.js';
import { exportColumns } from '../modules/registry.js';
import { statusLabel } from '../db/statuses.js';
import { statusesOf } from '../../shared/statuses.js';
import { listTags } from '../db/tags.js';
import { toCsv } from '../../shared/csv.js';
import { kindLabel } from '../../shared/trade.js';

const HEADER = [
  'name',
  'status',
  'phone',
  'other phones',
  'email',
  'other emails',
  'contact',
  'website',
  'other websites',
  'city',
  'type',
  'to sell them',
  'product info',
  'tags',
  'next action',
  'email to send on',
  'next meeting',
  'link sent on',
  'last call',
  'number of calls',
  'assigned to',
  'SIRET',
  'notes',
];

/** “2026-12-23 14:30”, Paris time: read as a date by Excel and Google Sheets */
const dateTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Paris',
  dateStyle: 'short',
  timeStyle: 'short',
});
const when = (value: string | null) => (value ? dateTime.format(new Date(value)) : null);

export function leadsCsv(ids: readonly number[]): string {
  const tags = new Map(listTags().map((tag) => [tag.id, tag.label]));
  const products = listProducts();
  const callCount = (id: number) =>
    db().select({ n: count() }).from(callLogs).where(eq(callLogs.lead_id, id)).get()!.n;
  const extra = exportColumns();
  return toCsv(
    [...HEADER, ...extra.map(({ header }) => header)],
    ids.map((id) => {
      const row = getLeadRow(id);
      const record = leadRecord(row);
      const lead = toSummary(row);
      const others = (all: readonly string[] | undefined, main: string | null) =>
        (all ?? []).filter((value) => value !== main);
      return [
        lead.name,
        statusesOf(lead).map(statusLabel).join(', '),
        formatPhone(lead.phone, record?.country),
        others(record?.phones, lead.phone)
          .map((phone) => formatPhone(phone, record?.country))
          .join(', '),
        lead.email,
        others(leadEmails(row), lead.email).join(', '),
        record?.contactName,
        lead.website,
        lead.otherWebsites.join(', '),
        lead.city,
        lead.activity && kindLabel(lead.activity).toLowerCase(),
        lead.salesPlan ? salesPlanText(lead.salesPlan, products) : null,
        lead.salesPlan ? salesPlanValuesText(lead.salesPlan, products) : null,
        lead.tagIds.flatMap((tagId) => tags.get(tagId) ?? []).join(', '),
        when(lead.nextActionAt),
        when(lead.emailDueAt),
        when(lead.meetings[0]?.at ?? null),
        when(lead.linkSentAt),
        when(lead.lastCallAt),
        callCount(id),
        lead.assignedUserName,
        record?.siret,
        row.notes,
        ...extra.map(({ value }) => value(id)),
      ];
    }),
  );
}

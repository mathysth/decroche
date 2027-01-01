/**
 * What the assistant proposes: how to read it before clicking, and how to do it. Everything goes through the routes of
 * the application's buttons, with the person's session: same rights, same checks, same log.
 */
import {
  accountOptions,
  api,
  ApiError,
  BILLING_LABELS,
  blockLead,
  CALL_OUTCOME_LABELS,
  createTag,
  displayPhone,
  errorMessage,
  formatDay,
  formatShortCents,
  type ImportReport,
  type LeadDetail,
  leadName,
  leads,
  type LeadSummary,
  type LeadView,
  loadAccountOptions,
  loadLeads,
  loadTags,
  momentInText,
  placeDraft,
  products,
  refreshSummary,
  SALE_STATUS_LABELS,
  service,
  setLeadStatus,
  statusLabel,
  tags,
  tr,
  trServer,
  withColon,
  upsertLead,
  views,
} from '../../../sdk/ui';
import type { AssistantAction, ModuleCard } from '../shared/assistant';

export interface Described {
  title: string;
  /** Button verb */
  verb: string;
  /** What will be written or changed, one line per fact */
  lines: string[];
  /** Clients concerned, to open with one click */
  clients: { id: number; reason?: string }[];
  danger?: boolean;
}

const join = (parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(', ');
const productName = (id: number | null) => products.value.find((item) => item.id === id)?.name;
export const personName = (id: number | null): string =>
  accountOptions.value.find((item) => item.id === id)?.name ?? '';
export const clientName = (id: number): string => {
  const lead = leads.value.find((item) => item.id === id);
  return lead ? leadName(lead) : tr('Client no. {id}', { id });
};

/** A value from a module, as it will be stored */
function written({ value, format }: ModuleCard['values'][number]): string {
  if (format === 'money') return formatShortCents(Number(value));
  if (format === 'date') return formatDay(String(value));
  if (format === 'choice') return trServer(String(value));
  return typeof value === 'boolean' ? (value ? tr('Yes') : tr('No')) : String(value);
}

export function describe(action: AssistantAction): Described {
  const ids =
    'clientIds' in action ? action.clientIds : 'clientId' in action ? [action.clientId] : [];
  const clients = ids.map((id) => ({ id }));
  const count = ids.length;
  switch (action.type) {
    case 'create_clients':
      return {
        title: tr('Create {count} {count:client|clients}', { count: action.clients.length }),
        verb: tr('Create'),
        lines: [
          ...action.clients.map(({ name, website, email, phone, city, notes }) =>
            join([name, city, displayPhone(phone), email, website, notes]),
          ),
          ...(action.readWebsites && action.clients.some(({ website }) => website)
            ? [tr('I then read their website to fill in their record.')]
            : []),
        ],
        clients: [],
      };
    case 'update_client':
      return {
        title: tr('Edit the client'),
        verb: tr('Save'),
        lines: [
          action.name && tr('Name: {value}', { value: action.name }),
          action.website && tr('Website: {value}', { value: action.website }),
          action.addEmail && tr('Extra email: {value}', { value: action.addEmail }),
          action.phone && tr('Phone: {value}', { value: displayPhone(action.phone) }),
          action.city && tr('City: {value}', { value: action.city }),
          action.notes && tr('Memo: {value}', { value: action.notes }),
        ].filter((line) => !!line) as string[],
        clients,
      };
    case 'set_status':
      return {
        title: tr('Move to “{status}”', { status: statusLabel(action.status) }),
        verb: tr('Change'),
        lines: action.note ? [action.note] : [],
        clients,
      };
    case 'schedule':
      return {
        title: action.at
          ? action.what === 'call'
            ? tr('Schedule a call {when}', { when: momentInText(action.at) })
            : tr('Schedule an email {when}', { when: momentInText(action.at) })
          : action.what === 'call'
            ? tr('Remove the scheduled call')
            : tr('Remove the scheduled email'),
        verb: action.at ? tr('Schedule') : tr('Remove'),
        lines: [],
        clients,
      };
    case 'log_call':
      return {
        title: tr('Log a call: {outcome}', { outcome: CALL_OUTCOME_LABELS[action.outcome] }),
        verb: tr('Note it'),
        lines: [
          ...(action.note ? [action.note] : []),
          ...(action.callbackAt
            ? [tr('Callback planned for {when}', { when: momentInText(action.callbackAt) })]
            : []),
        ],
        clients,
      };
    case 'add_note':
      return { title: tr('Add a note'), verb: tr('Add'), lines: [action.text], clients };
    case 'tag':
      return {
        title: tr('Change tags'),
        verb: tr('Change'),
        lines: [
          ...(action.add.length ? [tr('Add: {list}', { list: join(action.add) })] : []),
          ...(action.remove.length ? [tr('Remove: {list}', { list: join(action.remove) })] : []),
        ],
        clients,
      };
    case 'plan_products':
      return {
        title: tr('Change what we want to sell {count:them|them}', { count }),
        verb: tr('Change'),
        lines: [
          ...(action.add.length
            ? [tr('Add: {list}', { list: join(action.add.map(productName)) })]
            : []),
          ...(action.remove.length
            ? [tr('Remove: {list}', { list: join(action.remove.map(productName)) })]
            : []),
        ],
        clients,
      };
    case 'assign':
      return {
        title: action.personId
          ? tr('Assign to {name}', { name: personName(action.personId) })
          : tr('Unassign'),
        verb: tr('Assign'),
        lines: [],
        clients,
      };
    case 'save_list':
      return {
        title: tr('Save the list “{name}”', { name: action.name }),
        verb: tr('Keep'),
        lines: [],
        clients: action.clients,
      };
    case 'write_email':
      return {
        title: tr('Write an email'),
        verb: tr('Write and review'),
        lines: [action.instruction],
        clients,
      };
    case 'read_websites':
      return {
        title: tr('Read their {count:website|websites}', { count }),
        verb: tr('Read it'),
        lines: [
          tr('Manual edits on their {count:record|records} are replaced.', {
            count,
          }),
        ],
        clients,
      };
    case 'do_not_contact':
      return {
        title: tr('Never contact again'),
        verb: tr('Do not contact'),
        lines: [action.reason],
        clients,
        danger: true,
      };
    case 'find_clients':
      return {
        title: tr('Look for {count} new {count:client|clients}', {
          count: action.count,
        }),
        verb: tr('Open in Find'),
        lines: [action.request],
        clients: [],
      };
    case 'add_sale':
      return {
        title: tr('Log a sale: {status}', { status: SALE_STATUS_LABELS[action.status] }),
        verb: tr('Note it'),
        lines: [
          ...action.lines.map(({ label, amountCents, billing }) =>
            join([label, formatShortCents(amountCents), BILLING_LABELS[billing].toLowerCase()]),
          ),
          ...(action.depositPercent
            ? [tr('Deposit: {percent}%', { percent: action.depositPercent })]
            : []),
          ...(action.notes ? [action.notes] : []),
        ],
        clients,
      };
    case 'module': {
      const { label, values } = action.card;
      return {
        title: trServer(label),
        verb: tr('Approve'),
        lines: values
          .filter(({ format }) => format !== 'client')
          .map((value) => `${withColon(trServer(value.label))} ${written(value)}`),
        clients: values.flatMap(({ value, format }) =>
          format === 'client' ? [{ id: Number(value) }] : [],
        ),
      };
    }
    case 'add_product':
      return {
        title: tr('Add a product'),
        verb: tr('Add'),
        lines: [
          join([
            action.name,
            action.priceMinCents !== null &&
              [action.priceMinCents, action.priceMaxCents]
                .filter((cents) => cents !== null)
                .map((cents) => formatShortCents(cents))
                .join(' – '),
            BILLING_LABELS[action.billing].toLowerCase(),
          ]),
          ...(action.description ? [action.description] : []),
        ],
        clients: [],
      };
  }
}

interface Done {
  outcome: string;
  to?: string;
  /** The rest happens over there: we go straight to it */
  leave?: boolean;
}

/** The same step for each one; a refusal does not stop the others, and it is reported */
async function forEach(
  ids: readonly number[],
  gesture: (lead: LeadSummary) => Promise<LeadDetail | void>,
): Promise<string> {
  let done = 0;
  let refused = '';
  for (const id of ids) {
    try {
      const known = leads.value.find((item) => item.id === id);
      const detail = await gesture(known ?? (await api.get<LeadDetail>(`/leads/${id}`)));
      if (detail) upsertLead(detail);
      done += 1;
    } catch (error) {
      // Server unreachable: no point trying the next ones
      if (error instanceof ApiError && error.status === 0 && !done) throw error;
      refused = `${withColon(clientName(id))} ${errorMessage(error)}`;
    }
  }
  void refreshSummary();
  if (!done) throw new Error(refused);
  return refused
    ? tr('Done for {done} of {total}. {refused}', { done, total: ids.length, refused })
    : tr('Done for {done} {done:client|clients}', { done });
}
const single = (ids: readonly number[]) => (ids.length === 1 ? `/clients/${ids[0]}` : undefined);

export async function runAction(action: AssistantAction): Promise<Done> {
  switch (action.type) {
    case 'create_clients': {
      const report = await api.post<ImportReport>('/import/rows', {
        rows: action.clients,
        autoCollect: action.readWebsites,
      });
      await loadLeads();
      void refreshSummary();
      const refused = [...report.duplicates, ...report.blocked, ...report.invalid].map(
        ({ label, reason }) => `${withColon(label)} ${trServer(reason)}`,
      );
      const count = report.created.length;
      if (!count) throw new Error(refused.join('. '));
      return {
        outcome: [tr('{count} {count:client|clients} created', { count }), ...refused].join('. '),
        to: count === 1 ? `/clients/${report.created[0]!.id}` : '/clients?filter=new',
      };
    }
    case 'update_client': {
      const { clientId, addEmail, name, website, phone, city, notes } = action;
      const fields = { name, website, phone, city, notes };
      if (addEmail) upsertLead(await api.patch(`/leads/${clientId}/emails`, { add: addEmail }));
      if (Object.values(fields).some(Boolean))
        upsertLead(await api.patch(`/leads/${clientId}`, fields));
      return { outcome: tr('Client updated'), to: `/clients/${clientId}` };
    }
    case 'set_status': {
      const { status, note } = action;
      const outcome = await forEach(action.clientIds, async ({ id }) => {
        // Stage chosen on purpose: no call is made up in the log
        await setLeadStatus(id, status, {
          exact: true,
          statusNote: note ? { note, includeInAi: true } : undefined,
        });
      });
      return { outcome, to: single(action.clientIds) };
    }
    case 'schedule': {
      const field = action.what === 'call' ? 'nextActionAt' : 'emailDueAt';
      return {
        outcome: await forEach(action.clientIds, ({ id }) =>
          api.patch<LeadDetail>(`/leads/${id}`, { [field]: action.at }),
        ),
        // In the discussion, what is planned is at the top
        to:
          action.clientIds.length === 1 ? `/clients/${action.clientIds[0]}/discussion` : undefined,
      };
    }
    case 'log_call': {
      const { clientId, outcome, note, callbackAt } = action;
      upsertLead(await api.post(`/leads/${clientId}/calls`, { outcome, note, callbackAt }));
      void refreshSummary();
      return { outcome: tr('Call logged'), to: `/clients/${clientId}/discussion` };
    }
    case 'add_note':
      return {
        outcome: await forEach(action.clientIds, ({ id }) =>
          api.post<LeadDetail>(`/leads/${id}/notes`, { text: action.text }),
        ),
        to: single(action.clientIds),
      };
    case 'tag': {
      const added: number[] = [];
      for (const label of action.add) added.push(await createTag(label));
      await loadTags();
      const removed = tags.value
        .filter(({ label }) =>
          action.remove.some((other) => other.toLowerCase() === label.toLowerCase()),
        )
        .map(({ id }) => id);
      return {
        outcome: await forEach(action.clientIds, ({ id, tagIds }) =>
          api.put<LeadDetail>(`/leads/${id}/tags`, {
            tagIds: [...new Set([...tagIds, ...added])].filter((tag) => !removed.includes(tag)),
          }),
        ),
        to: single(action.clientIds),
      };
    }
    case 'plan_products':
      return {
        outcome: await forEach(action.clientIds, ({ id, salesPlan }) =>
          api.put<LeadDetail>(`/leads/${id}/sales-plan`, {
            productIds: [...new Set([...(salesPlan?.productIds ?? []), ...action.add])].filter(
              (product) => !action.remove.includes(product),
            ),
          }),
        ),
        to: single(action.clientIds),
      };
    case 'assign': {
      const { changed, leads: updated } = await api.post<{ changed: number; leads: LeadSummary[] }>(
        '/leads/assign',
        { ids: action.clientIds, userId: action.personId },
      );
      for (const lead of updated) upsertLead(lead);
      return {
        outcome: tr('Done for {done} {done:client|clients}', { done: changed }),
        to: single(action.clientIds),
      };
    }
    case 'save_list': {
      const { view, views: all } = await api.post<{ view: LeadView; views: LeadView[] }>(
        '/modules/assistant/lists',
        { name: action.name, clients: action.clients },
      );
      views.value = all;
      return { outcome: tr('List saved'), to: `/clients?view=${view.id}` };
    }
    case 'write_email': {
      const { clientId, instruction } = action;
      const text = await api.post<{ subject: string; body: string }>(
        `/leads/${clientId}/messages/write`,
        { instruction, draft: null, language: null },
      );
      placeDraft(clientId, text);
      return {
        outcome: tr('Email written, waiting for your review'),
        to: `/clients/${clientId}/discussion?tab=mail`,
        leave: true,
      };
    }
    case 'read_websites':
      return {
        outcome: await forEach(action.clientIds, ({ id, website }) => {
          if (!website) throw new Error(tr('No website to read'));
          return api.post<LeadDetail>(`/leads/${id}/collect`, { mode: 'collect' });
        }),
        to: single(action.clientIds),
      };
    case 'do_not_contact':
      await blockLead(action.clientId, action.reason);
      return {
        outcome: tr('They are on the “Do not contact” list'),
        to: `/clients/${action.clientId}`,
      };
    case 'find_clients': {
      const askUrl = service('find.ask_url');
      if (!askUrl) throw new Error(tr('This module is off.'));
      return {
        outcome: tr('Your request is ready in Find'),
        to: askUrl(action.request, action.count),
        leave: true,
      };
    }
    case 'add_sale': {
      const leadId = action.clientId;
      await api.post('/sales', { ...action, leadId });
      return { outcome: tr('Sale recorded'), to: `/clients/${leadId}/sales` };
    }
    case 'module': {
      const { module, action: name, input, card } = action;
      await api.post('/modules/assistant/actions/run', { module, action: name, input });
      return { outcome: tr('It’s done'), to: card.to };
    }
    case 'add_product': {
      const result = await api.post<{ products: typeof products.value }>('/products', {
        ...action,
        fields: [],
      });
      products.value = result.products;
      return { outcome: tr('Product added'), to: '/settings/products' };
    }
  }
}

/** Team names are only loaded if an action mentions them */
export function prepareNames(action: AssistantAction): void {
  if (action.type === 'assign' && !accountOptions.value.length) void loadAccountOptions();
}

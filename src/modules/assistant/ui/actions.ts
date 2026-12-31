/**
 * Ce que l'assistant propose : comment le lire avant de cliquer, et comment le faire. Tout passe par les routes des
 * boutons de l'application, avec la session de la personne : mêmes droits, mêmes vérifications, même journal.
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
  upsertLead,
  views,
} from '../../../sdk/ui';
import type { AssistantAction, ModuleCard } from '../shared/assistant';

export interface Described {
  title: string;
  /** Verbe du bouton */
  verb: string;
  /** Ce qui sera écrit ou changé, une ligne par fait */
  lines: string[];
  /** Clients concernés, à ouvrir d'un clic */
  clients: { id: number; reason?: string }[];
  danger?: boolean;
}

const join = (parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(', ');
const productName = (id: number | null) => products.value.find((item) => item.id === id)?.name;
export const personName = (id: number | null): string =>
  accountOptions.value.find((item) => item.id === id)?.name ?? '';
export const clientName = (id: number): string => {
  const lead = leads.value.find((item) => item.id === id);
  return lead ? leadName(lead) : tr('Client n° {id}', { id });
};

/** Une valeur d'un module, telle qu'elle sera gardée */
function written({ value, format }: ModuleCard['values'][number]): string {
  if (format === 'money') return formatShortCents(Number(value));
  if (format === 'date') return formatDay(String(value));
  if (format === 'choice') return trServer(String(value));
  return typeof value === 'boolean' ? (value ? tr('Oui') : tr('Non')) : String(value);
}

export function describe(action: AssistantAction): Described {
  const ids =
    'clientIds' in action ? action.clientIds : 'clientId' in action ? [action.clientId] : [];
  const clients = ids.map((id) => ({ id }));
  const count = ids.length;
  switch (action.type) {
    case 'create_clients':
      return {
        title: tr('Créer {count} {count:fiche|fiches}', { count: action.clients.length }),
        verb: tr('Créer'),
        lines: [
          ...action.clients.map(({ name, website, email, phone, city, notes }) =>
            join([name, city, displayPhone(phone), email, website, notes]),
          ),
          ...(action.readWebsites && action.clients.some(({ website }) => website)
            ? [tr('Je lis ensuite leur site pour remplir leur fiche.')]
            : []),
        ],
        clients: [],
      };
    case 'update_client':
      return {
        title: tr('Corriger la fiche'),
        verb: tr('Enregistrer'),
        lines: [
          action.name && tr('Nom : {value}', { value: action.name }),
          action.website && tr('Site : {value}', { value: action.website }),
          action.addEmail && tr('E-mail en plus : {value}', { value: action.addEmail }),
          action.phone && tr('Téléphone : {value}', { value: displayPhone(action.phone) }),
          action.city && tr('Ville : {value}', { value: action.city }),
          action.notes && tr('Mémo : {value}', { value: action.notes }),
        ].filter((line) => !!line) as string[],
        clients,
      };
    case 'set_status':
      return {
        title: tr('Passer à « {status} »', { status: statusLabel(action.status) }),
        verb: tr('Changer'),
        lines: action.note ? [action.note] : [],
        clients,
      };
    case 'schedule':
      return {
        title: action.at
          ? action.what === 'call'
            ? tr('Prévoir un appel {when}', { when: momentInText(action.at) })
            : tr('Prévoir un e-mail {when}', { when: momentInText(action.at) })
          : action.what === 'call'
            ? tr('Retirer l’appel prévu')
            : tr('Retirer l’e-mail prévu'),
        verb: action.at ? tr('Prévoir') : tr('Retirer'),
        lines: [],
        clients,
      };
    case 'log_call':
      return {
        title: tr('Noter un appel : {outcome}', { outcome: CALL_OUTCOME_LABELS[action.outcome] }),
        verb: tr('Noter'),
        lines: [
          ...(action.note ? [action.note] : []),
          ...(action.callbackAt
            ? [tr('Rappel prévu {when}', { when: momentInText(action.callbackAt) })]
            : []),
        ],
        clients,
      };
    case 'add_note':
      return { title: tr('Ajouter une note'), verb: tr('Ajouter'), lines: [action.text], clients };
    case 'tag':
      return {
        title: tr('Changer les tags'),
        verb: tr('Changer'),
        lines: [
          ...(action.add.length ? [tr('Ajouter : {list}', { list: join(action.add) })] : []),
          ...(action.remove.length ? [tr('Enlever : {list}', { list: join(action.remove) })] : []),
        ],
        clients,
      };
    case 'plan_products':
      return {
        title: tr('Changer ce qu’on veut {count:lui|leur} vendre', { count }),
        verb: tr('Changer'),
        lines: [
          ...(action.add.length
            ? [tr('Ajouter : {list}', { list: join(action.add.map(productName)) })]
            : []),
          ...(action.remove.length
            ? [tr('Enlever : {list}', { list: join(action.remove.map(productName)) })]
            : []),
        ],
        clients,
      };
    case 'assign':
      return {
        title: action.personId
          ? tr('Confier à {name}', { name: personName(action.personId) })
          : tr('Ne plus confier à personne'),
        verb: tr('Confier'),
        lines: [],
        clients,
      };
    case 'save_list':
      return {
        title: tr('Garder la liste « {name} »', { name: action.name }),
        verb: tr('Garder'),
        lines: [],
        clients: action.clients,
      };
    case 'write_email':
      return {
        title: tr('Écrire un e-mail'),
        verb: tr('Écrire et relire'),
        lines: [action.instruction],
        clients,
      };
    case 'read_websites':
      return {
        title: tr('Lire {count:son site|leurs sites}', { count }),
        verb: tr('Lire'),
        lines: [
          tr('Ce qui a été corrigé à la main sur {count:sa fiche|leurs fiches} est remplacé.', {
            count,
          }),
        ],
        clients,
      };
    case 'do_not_contact':
      return {
        title: tr('Ne plus jamais contacter'),
        verb: tr('Ne plus contacter'),
        lines: [action.reason],
        clients,
        danger: true,
      };
    case 'find_clients':
      return {
        title: tr('Chercher {count} {count:nouveau client|nouveaux clients}', {
          count: action.count,
        }),
        verb: tr('Ouvrir dans Trouver'),
        lines: [action.request],
        clients: [],
      };
    case 'add_sale':
      return {
        title: tr('Noter une vente : {status}', { status: SALE_STATUS_LABELS[action.status] }),
        verb: tr('Noter'),
        lines: [
          ...action.lines.map(({ label, amountCents, billing }) =>
            join([label, formatShortCents(amountCents), BILLING_LABELS[billing].toLowerCase()]),
          ),
          ...(action.depositPercent
            ? [tr('Acompte : {percent} %', { percent: action.depositPercent })]
            : []),
          ...(action.notes ? [action.notes] : []),
        ],
        clients,
      };
    case 'module': {
      const { label, values } = action.card;
      return {
        title: trServer(label),
        verb: tr('Valider'),
        lines: values
          .filter(({ format }) => format !== 'client')
          .map((value) => `${trServer(value.label)} : ${written(value)}`),
        clients: values.flatMap(({ value, format }) =>
          format === 'client' ? [{ id: Number(value) }] : [],
        ),
      };
    }
    case 'add_product':
      return {
        title: tr('Ajouter un produit'),
        verb: tr('Ajouter'),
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
  /** La suite se passe là-bas : on y va tout de suite */
  leave?: boolean;
}

/** Le même geste pour chacun ; un refus n'arrête pas les autres, et il est dit */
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
      // Serveur injoignable : inutile d'essayer les suivants
      if (error instanceof ApiError && error.status === 0 && !done) throw error;
      refused = `${clientName(id)} : ${errorMessage(error)}`;
    }
  }
  void refreshSummary();
  if (!done) throw new Error(refused);
  return refused
    ? tr('Fait pour {done} sur {total}. {refused}', { done, total: ids.length, refused })
    : tr('Fait pour {done} {done:client|clients}', { done });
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
        ({ label, reason }) => `${label} : ${trServer(reason)}`,
      );
      const count = report.created.length;
      if (!count) throw new Error(refused.join('. '));
      return {
        outcome: [tr('{count} {count:fiche créée|fiches créées}', { count }), ...refused].join(
          '. ',
        ),
        to: count === 1 ? `/clients/${report.created[0]!.id}` : '/clients?filter=new',
      };
    }
    case 'update_client': {
      const { clientId, addEmail, name, website, phone, city, notes } = action;
      const fields = { name, website, phone, city, notes };
      if (addEmail) upsertLead(await api.patch(`/leads/${clientId}/emails`, { add: addEmail }));
      if (Object.values(fields).some(Boolean))
        upsertLead(await api.patch(`/leads/${clientId}`, fields));
      return { outcome: tr('Fiche à jour'), to: `/clients/${clientId}` };
    }
    case 'set_status': {
      const { status, note } = action;
      const outcome = await forEach(action.clientIds, async ({ id }) => {
        // Étape choisie exprès : aucun appel n'est inventé dans le journal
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
        // Dans la discussion, ce qui est prévu est en haut
        to:
          action.clientIds.length === 1 ? `/clients/${action.clientIds[0]}/discussion` : undefined,
      };
    }
    case 'log_call': {
      const { clientId, outcome, note, callbackAt } = action;
      upsertLead(await api.post(`/leads/${clientId}/calls`, { outcome, note, callbackAt }));
      void refreshSummary();
      return { outcome: tr('Appel noté'), to: `/clients/${clientId}/discussion` };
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
        outcome: tr('Fait pour {done} {done:client|clients}', { done: changed }),
        to: single(action.clientIds),
      };
    }
    case 'save_list': {
      const { view, views: all } = await api.post<{ view: LeadView; views: LeadView[] }>(
        '/modules/assistant/lists',
        { name: action.name, clients: action.clients },
      );
      views.value = all;
      return { outcome: tr('Liste gardée'), to: `/clients?view=${view.id}` };
    }
    case 'write_email': {
      const { clientId, instruction } = action;
      const text = await api.post<{ subject: string; body: string }>(
        `/leads/${clientId}/messages/write`,
        { instruction, draft: null, language: null },
      );
      placeDraft(clientId, text);
      return {
        outcome: tr('E-mail écrit, il attend ta relecture'),
        to: `/clients/${clientId}/discussion?tab=mail`,
        leave: true,
      };
    }
    case 'read_websites':
      return {
        outcome: await forEach(action.clientIds, ({ id, website }) => {
          if (!website) throw new Error(tr('Pas de site à lire'));
          return api.post<LeadDetail>(`/leads/${id}/collect`, { mode: 'collect' });
        }),
        to: single(action.clientIds),
      };
    case 'do_not_contact':
      await blockLead(action.clientId, action.reason);
      return {
        outcome: tr('Il est dans « Ne plus contacter »'),
        to: `/clients/${action.clientId}`,
      };
    case 'find_clients': {
      const askUrl = service('find.ask_url');
      if (!askUrl) throw new Error(tr('Ce module est éteint.'));
      return {
        outcome: tr('Ta demande est prête dans Trouver'),
        to: askUrl(action.request, action.count),
        leave: true,
      };
    }
    case 'add_sale': {
      const leadId = action.clientId;
      await api.post('/sales', { ...action, leadId });
      return { outcome: tr('Vente notée'), to: `/clients/${leadId}/sales` };
    }
    case 'module': {
      const { module, action: name, input, card } = action;
      await api.post('/modules/assistant/actions/run', { module, action: name, input });
      return { outcome: tr('C’est fait'), to: card.to };
    }
    case 'add_product': {
      const result = await api.post<{ products: typeof products.value }>('/products', {
        ...action,
        fields: [],
      });
      products.value = result.products;
      return { outcome: tr('Produit ajouté'), to: '/settings/products' };
    }
  }
}

/** Les noms de l'équipe ne sont chargés que si une action en parle */
export function prepareNames(action: AssistantAction): void {
  if (action.type === 'assign' && !accountOptions.value.length) void loadAccountOptions();
}

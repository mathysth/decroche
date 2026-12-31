/** Liste des prospects partagée par les vues (tableau, colonnes, à appeler, session d'appels) et petites aides */
import { ref, shallowReactive } from 'vue';

import type { LeadDetail, LeadSummary } from '../shared/types';
import { api, errorMessage } from './api';
import { toast } from './feedback';
import { refreshSummary } from './summary';
import { tr } from '../shared/i18n';

export const leads = ref<LeadSummary[]>([]);
export const leadsLoaded = ref(false);
export const leadsError = ref<string | null>(null);

/** Changements faits ici depuis l'ouverture : une liste demandée avant l'un d'eux est déjà périmée à son arrivée */
let edits = 0;
let loadedAt = 0;

export async function loadLeads(): Promise<void> {
  try {
    const before = edits;
    const list = await api.get<LeadSummary[]>('/leads');
    if (before !== edits) return await loadLeads();
    leads.value = list;
    loadedAt = Date.now();
    leadsError.value = null;
  } catch (error) {
    leadsError.value = error instanceof Error ? error.message : String(error);
  } finally {
    leadsLoaded.value = true;
  }
}

/** Relit la liste si elle a plus de `seconds` secondes (retour sur l'onglet, attente) */
export async function refreshLeads(seconds: number): Promise<void> {
  if (leadsLoaded.value && Date.now() - loadedAt > seconds * 1000) await loadLeads();
}

/**
 * Dernières fiches lues : une conversation déjà ouverte s'affiche tout de suite, et suit ce qu'on change
 * ailleurs (liste, étapes, « Annuler »).
 */
const DETAILS_MAX = 40;
export const details = shallowReactive(new Map<number, LeadDetail>());
function keepDetail(detail: LeadDetail): void {
  details.delete(detail.id);
  details.set(detail.id, detail);
  if (details.size > DETAILS_MAX) details.delete(details.keys().next().value!);
}

/**
 * Remplace un client de la liste après un geste sur lui. `read` : simplement relu, rien n'a changé ici, et la liste en
 * chemin reste bonne.
 */
export function upsertLead(detail: LeadSummary | LeadDetail, { read = false } = {}): void {
  if (!read) edits += 1;
  if ('calls' in detail) keepDetail(detail);
  const index = leads.value.findIndex((lead) => lead.id === detail.id);
  const summary: LeadSummary = {
    id: detail.id,
    name: detail.name,
    website: detail.website,
    otherWebsites: detail.otherWebsites,
    email: detail.email,
    phone: detail.phone,
    city: detail.city,
    status: detail.status,
    role: detail.role,
    alsoStatuses: detail.alsoStatuses,
    awaitingSince: detail.awaitingSince,
    sentEmails: detail.sentEmails,
    tagIds: detail.tagIds,
    salesPlan: detail.salesPlan,
    nextActionAt: detail.nextActionAt,
    emailDueAt: detail.emailDueAt,
    linkSentAt: detail.linkSentAt,
    meetings: detail.meetings,
    contactNames: detail.contactNames,
    jobState: detail.jobState,
    jobStep: detail.jobStep,
    jobError: detail.jobError,
    facts: detail.facts,
    updatedAt: detail.updatedAt,
    activity: detail.activity,
    photo: detail.photo,
    contactName: detail.contactName,
    capacity: detail.capacity,
    source: detail.source,
    lastCallAt: detail.lastCallAt,
    lastNote: detail.lastNote,
    lastContactAt: detail.lastContactAt,
    fitScore: detail.fitScore,
    followUp: detail.followUp,
    followUpStage: detail.followUpStage,
    journey: detail.journey,
    autoSequence: detail.autoSequence,
    replyAt: detail.replyAt,
    replyExcerpt: detail.replyExcerpt,
    assignedUserId: detail.assignedUserId,
    assignedUserName: detail.assignedUserName,
  };
  if (index >= 0) leads.value.splice(index, 1, summary);
  else leads.value.unshift(summary);
}

export function removeLeadLocally(id: number): void {
  edits += 1;
  details.delete(id);
  leads.value = leads.value.filter((lead) => lead.id !== id);
}

/** Fiche après une action qu'on peut annuler */
export type Undoable = LeadDetail & { undoId?: number };

/**
 * `status` : clé d'un statut de l'admin ; `nextActionAt` : date du rappel (askCallbackDate) ; `exact` : étape
 * choisie exprès, même pour revenir en arrière ; `add` : coché à côté des autres, sans les remplacer
 */
export async function setLeadStatus(
  id: number,
  status: string,
  {
    nextActionAt,
    exact,
    add,
    statusNote,
  }: {
    nextActionAt?: string;
    exact?: boolean;
    add?: boolean;
    statusNote?: { note: string; includeInAi: boolean };
  } = {},
): Promise<Undoable> {
  const detail = await api.patch<Undoable>(`/leads/${id}`, {
    status,
    nextActionAt,
    exact,
    addStatus: add,
    statusNote,
  });
  upsertLead(detail);
  void refreshSummary();
  return detail;
}

/** Remet un client comme il était avant un geste */
export type Undo = () => Promise<LeadDetail>;
export const undoOf = ({ id, undoId }: Undoable): Undo[] =>
  undoId ? [() => api.post<LeadDetail>(`/leads/${id}/undo/${undoId}`)] : [];

/** Message avec « Annuler » : le client, ou chacun d'eux, redevient comme avant */
export function toastUndo(
  message: string,
  done: Undoable | readonly Undo[],
  undone?: () => void,
): void {
  const steps = 'id' in done ? undoOf(done) : done;
  if (!steps.length) {
    toast(message);
    return;
  }
  toast(message, 'ok', steps.length > 1 ? 12_000 : undefined, {
    label: tr('Annuler'),
    run: async () => {
      let refused = '';
      // À rebours : le dernier geste sur un client s'annule le premier
      for (const undo of [...steps].reverse()) {
        try {
          upsertLead(await undo());
        } catch (error) {
          refused = errorMessage(error);
        }
      }
      void refreshSummary();
      if (refused) toast(refused, 'danger');
      else {
        undone?.();
        toast(tr('C’est annulé'));
      }
    },
  });
}

/* ---- Vus récemment : proposés par la recherche avant de taper ------------------------------------------ */
const RECENT_KEY = 'decroche.recentLeads';
const RECENT_MAX = 6;
function readRecent(): number[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(ids) ? ids.filter((id): id is number => typeof id === 'number') : [];
  } catch {
    return [];
  }
}
export const recentIds = ref<number[]>(readRecent());
export function markViewed(id: number): void {
  recentIds.value = [id, ...recentIds.value.filter((other) => other !== id)].slice(0, RECENT_MAX);
  localStorage.setItem(RECENT_KEY, JSON.stringify(recentIds.value));
}

export async function doNotContact(id: number, reason: string): Promise<Undoable> {
  const detail = await api.post<Undoable>(`/leads/${id}/do-not-contact`, { reason });
  upsertLead(detail);
  void refreshSummary();
  return detail;
}

export function hostOf(url: string | null | undefined): string {
  if (!url) return '';
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** Page sans le protocole : « lamarbrerie.fr/privatisation » */
export const pageLabel = (url: string) => {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/\/$/, '');
    return `${parsed.hostname.replace(/^www\./, '')}${path.length > 1 ? path : ''}`;
  } catch {
    return hostOf(url);
  }
};

export function leadName(lead: Pick<LeadSummary, 'id' | 'name' | 'website' | 'email'>): string {
  return lead.name || hostOf(lead.website) || lead.email || tr('Client {id}', { id: lead.id });
}

export function initialOf(name: string): string {
  return (name.match(/[\p{L}\p{N}]/u)?.[0] ?? '?').toUpperCase();
}

/** Origine regroupée pour les filtres */
export type SourceKind = 'recherche' | 'import' | 'manuel' | 'autre';

export const SOURCE_LABELS: Record<SourceKind, string> = {
  recherche: tr('Recherche'),
  import: tr('Import'),
  manuel: tr('Saisie manuelle'),
  autre: tr('Autre'),
};

export function sourceKind(source: string | null): SourceKind {
  const value = (source ?? '').toLowerCase();
  if (value.startsWith('recherche')) return 'recherche';
  if (value.includes('manuel')) return 'manuel';
  if (value.includes('csv') || value.includes('import') || value.includes('url')) return 'import';
  return 'autre';
}

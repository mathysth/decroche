/** Modules allumés, et ce que le noyau leur demande. Rien ici ne nomme un module. */
import type { NextFunction, Request, Response } from 'express';

import type { ModuleFacts } from '../../shared/modules.js';
import {
  provideTrade,
  recordFieldKey,
  recordFieldText,
  type RecordFieldGroup,
  type Trade,
} from '../../shared/trade.js';
import type { SalePayment, SaleSchedule } from '../../shared/sales.js';
import type { LeadRecord } from '../../shared/types.js';
import { NotFoundError } from '../lib/errors.js';
import { provideSearchTargets } from '../services/search-targets.js';
import { registeredModules } from './registered.js';
import { moduleRows } from './state.js';
import type { AiStep, EmailImage, EmailToken, PromptId, Refusal, ServerModule } from './types.js';

function chosen(module: ServerModule): boolean {
  if (module.manifest.always) return true;
  const row = moduleRows().get(module.manifest.id);
  return row ? row.enabled === 1 : module.manifest.enabledByDefault === true;
}

/** Allumés, dépendances comprises : un module dont l'appui est éteint ne tourne pas */
export function activeModules(): ServerModule[] {
  const active: ServerModule[] = [];
  const ids = new Set<string>();
  for (const module of registeredModules()) {
    if (!chosen(module)) continue;
    if (!(module.manifest.requires ?? []).every((id) => ids.has(id))) continue;
    active.push(module);
    ids.add(module.manifest.id);
  }
  return active;
}

export const isModuleActive = (id: string): boolean =>
  activeModules().some(({ manifest }) => manifest.id === id);

/** Adresses d'un module éteint : comme si elles n'existaient pas */
export function requireModule(id: string) {
  return (_req: Request, _res: Response, next: NextFunction): void => {
    if (!isModuleActive(id)) throw new NotFoundError('Ce module est éteint.');
    next();
  };
}

/** Un module qui se trompe ne fait pas tomber la page : l'erreur va dans la console */
export function safely<T>(module: ServerModule, action: () => T, fallback: T): T {
  try {
    return action();
  } catch (error) {
    console.error(`[decroche] Module « ${module.manifest.id} »`, error);
    return fallback;
  }
}

export function moduleDetails(leadId: number): Record<string, unknown> {
  const details: Record<string, unknown> = {};
  for (const module of activeModules())
    if (module.lead?.detail)
      details[module.manifest.id] = safely(module, () => module.lead!.detail!(leadId), null);
  return details;
}

export function moduleFacts(leadId: number): Record<string, ModuleFacts> {
  const facts: Record<string, ModuleFacts> = {};
  for (const module of activeModules()) {
    const own = module.lead?.facts && safely(module, () => module.lead!.facts!(leadId), null);
    if (own) facts[module.manifest.id] = own;
  }
  return facts;
}

/** Sa meilleure note, si un module en donne une */
export function leadScore(leadId: number): number | null {
  const scores = activeModules().flatMap(
    (module) => safely(module, () => module.lead?.score?.(leadId), null) ?? [],
  );
  return scores.length ? Math.max(...scores) : null;
}

/** Déjà client d'après un module : son étape et ses relances ne bougent plus toutes seules */
export function isWonByModule(leadId: number): boolean {
  return activeModules().some(
    (module) => module.lead?.isWon && safely(module, () => module.lead!.isWon!(leadId), false),
  );
}

/** Il refuse : ce que chaque module a noté, à garder pour l'annuler */
export function leadRefused(refusal: Refusal): Record<string, unknown> {
  const kept: Record<string, unknown> = {};
  for (const module of activeModules()) {
    const own = module.lead?.refused && safely(module, () => module.lead!.refused!(refusal), null);
    if (own !== null && own !== undefined) kept[module.manifest.id] = own;
  }
  return kept;
}
/** Même si le module a été éteint entre-temps */
export function undoRefused(kept: Readonly<Record<string, unknown>>): void {
  for (const module of registeredModules())
    if (module.manifest.id in kept)
      safely(module, () => module.lead?.unrefused?.(kept[module.manifest.id]), undefined);
}

export async function beforeLeadOpens(leadId: number): Promise<void> {
  await Promise.all(
    activeModules().map(async (module) => {
      try {
        await module.lead?.beforeOpen?.(leadId);
      } catch (error) {
        console.error(`[decroche] Module « ${module.manifest.id} »`, error);
      }
    }),
  );
}
/** Avant de l'effacer pour de bon. Ici une erreur arrête tout : le client reste tant que ce qui est gardé ailleurs n'est pas retiré */
export async function beforeLeadDeleted(leadId: number): Promise<void> {
  for (const module of activeModules()) await module.lead?.beforeDelete?.(leadId);
}

/* ---- Ventes ------------------------------------------------------------------------------------------------------------- */

export function saleModules(
  saleId: number,
  payments: SalePayment[],
  asOf: string,
): { modules: Record<string, unknown>; schedule: SaleSchedule | null } {
  const modules: Record<string, unknown> = {};
  let schedule: SaleSchedule | null = null;
  for (const module of activeModules()) {
    const { sale, manifest } = module;
    if (sale?.detail) modules[manifest.id] = safely(module, () => sale.detail!(saleId), null);
    schedule ??= safely(module, () => sale?.schedule?.(saleId, payments, asOf) ?? null, null);
  }
  return { modules, schedule };
}
/** Pour le journal, modules éteints compris. Une erreur arrête le geste : rien ne se fait sans sa ligne. */
export function auditedByModules(saleId: number) {
  const parts = registeredModules().flatMap(({ sale }) => sale?.audited?.(saleId) ?? []);
  return {
    values: Object.assign({}, ...parts.map(({ values }) => values)) as Record<string, unknown>,
    marks: Object.assign({}, ...parts.map(({ marks }) => marks ?? {})) as Record<string, unknown>,
  };
}

/* ---- Textes de l'IA : le dernier module allumé l'emporte sur ceux dont il dépend ------------------------------------ */

function last<T>(pick: (module: ServerModule) => T | undefined): T | undefined {
  return activeModules()
    .map(pick)
    .filter((value) => value !== undefined)
    .at(-1);
}

export const modulePrompt = (id: PromptId): string | undefined =>
  last((module) => module.ai?.prompts?.[id]);
export const moduleAiSteps = (): AiStep[] =>
  activeModules().flatMap(({ ai }) => [...(ai?.steps ?? [])]);
/** Même éteint : un travail commencé avant peut encore la lire */
export const moduleAiStep = (id: string): AiStep | undefined =>
  registeredModules()
    .flatMap(({ ai }) => ai?.steps ?? [])
    .find((step) => step.id === id);
export const learnedRules = () =>
  activeModules().find(({ ai }) => ai?.learnedRules)?.ai?.learnedRules ?? null;
export function searchSpent(cost: {
  searchId: number;
  usd: number;
  eur: number;
  webSearches: number;
}): void {
  for (const module of registeredModules()) module.ai?.spent?.(cost);
}
export const moduleEmailBrief = () => last((module) => module.ai?.emailBrief);
export const finishEmail = (body: string): string =>
  activeModules().reduce((text, module) => module.ai?.finishEmail?.(text) ?? text, body);
export function moduleRecordFacts(record: LeadRecord): Record<string, unknown> {
  const facts: Record<string, unknown> = Object.assign(
    {},
    ...activeModules().map((module) => module.ai?.recordFacts?.(record) ?? {}),
  );
  for (const { moduleId, fields } of recordFieldGroups())
    for (const field of fields) {
      const text = recordFieldText(field, record.custom?.[recordFieldKey(moduleId, field)]);
      if (text) facts[field.label] = text;
    }
  return facts;
}

/** Données que les modules allumés laissent lire à l'assistant */
export const assistantTables = () => activeModules().flatMap(({ ai }) => ai?.tables ?? []);

/* ---- Le métier : types d'établissements, fiche, recherche --------------------------------------------------------- */

const recordFieldGroups = (): RecordFieldGroup[] =>
  activeModules().flatMap(({ manifest: { id, name, recordFields } }) =>
    recordFields?.length ? [{ moduleId: id, name, fields: recordFields }] : [],
  );

const writtenTypes = () =>
  activeModules().flatMap((module) => safely(module, () => module.businessTypes?.() ?? [], []));

/** Le dernier module qui décrit le bon client l'emporte, comme pour les textes de l'IA */
export const activeTrade = (): Trade => ({
  kinds: [
    ...activeModules().flatMap(({ manifest }) => manifest.leadKinds ?? []),
    ...writtenTypes().map(({ kind }) => kind),
  ],
  columns: activeModules().flatMap(({ manifest }) => manifest.search?.columns ?? []),
  examples: activeModules().flatMap(({ manifest }) => manifest.search?.examples ?? []),
  fit: last(({ manifest }) => manifest.search?.fit) ?? null,
  recordFields: recordFieldGroups(),
});
export const recordExtractors = () => activeModules().flatMap(({ record }) => record ?? []);

/** Le noyau lit le métier par ces deux portes, sans connaître le registre */
export function connectTrade(): void {
  provideTrade(activeTrade);
  provideSearchTargets(() => ({
    targets: [
      ...activeModules().flatMap(({ search }) => search?.targets ?? []),
      ...writtenTypes().map(({ target }) => target),
    ],
    reject: (candidate) => {
      for (const module of activeModules()) {
        const reason = safely(module, () => module.search?.reject?.(candidate) ?? null, null);
        if (reason) return reason;
      }
      return null;
    },
    legacyTags: Object.assign({}, ...activeModules().map(({ search }) => search?.legacyTags ?? {})),
  }));
}

/* ---- E-mails, export, valeurs proposées ------------------------------------------------------------------------------ */

export const emailTokens = (): EmailToken[] =>
  activeModules().flatMap((module) => [...(module.email?.tokens ?? [])]);

/** Liens que l'IA peut poser dans un e-mail à ce client */
export const usableEmailLinks = (leadId: number): { token: string; about: string }[] =>
  activeModules().flatMap((module) =>
    (module.email?.tokens ?? []).flatMap(({ token, about }) => {
      const text = about && safely(module, () => about(leadId), null);
      return text ? [{ token, about: text }] : [];
    }),
  );

export function emailImage(leadId: number): EmailImage | null {
  for (const module of activeModules()) {
    const image = module.email?.image && safely(module, () => module.email!.image!(leadId), null);
    if (image && /^https:\/\//i.test(image.url)) return image;
  }
  return null;
}

/** Filtres de la liste des clients, avec la clé gardée dans les vues : « <module>:<filtre> » */
export const moduleAiFilters = () =>
  activeModules().flatMap(({ manifest, ai }) =>
    (ai?.filters ?? []).map((filter) => ({ ...filter, key: `${manifest.id}:${filter.key}` })),
  );
export function resumeModules(): void {
  for (const module of registeredModules()) safely(module, () => module.resume?.(), undefined);
}

export const moduleSorts = () => activeModules().flatMap((module) => module.sorts ?? []);
export const exportColumns = () => activeModules().flatMap((module) => module.exportColumns ?? []);
export const moduleDefaults = (): NonNullable<ServerModule['defaults']> =>
  Object.assign({}, ...activeModules().map((module) => module.defaults ?? {}));

export function moduleStatuses(): Record<string, unknown> {
  const statuses: Record<string, unknown> = {};
  for (const module of activeModules())
    if (module.status) statuses[module.manifest.id] = safely(module, () => module.status!(), null);
  return statuses;
}

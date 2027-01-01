/** Context shared by the tabs of a lead's panel: the loaded record and action execution */
import { inject, type InjectionKey, type Ref } from 'vue';

import type { LeadDetail } from '../../../shared/types';

export interface LeadContext {
  id: Ref<number>;
  lead: Ref<LeadDetail | null>;
  /** Name of the running action (buttons disabled meanwhile) */
  busy: Ref<string | null>;
  /** Runs an action; if it returns the record, it replaces the displayed one. Errors as toasts. */
  act: (
    name: string,
    action: () => Promise<LeadDetail | void>,
    success?: string,
  ) => Promise<boolean>;
  reload: () => Promise<void>;
  close: () => void;
}

export const LEAD_CONTEXT: InjectionKey<LeadContext> = Symbol('lead-context');

export function useLead(): LeadContext {
  const context = inject(LEAD_CONTEXT);
  if (!context) throw new Error('useLead() hors de la page d’un client');
  return context;
}

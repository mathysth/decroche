/** Contexte partagé par les onglets du panneau d'un prospect : la fiche chargée et l'exécution des actions */
import { inject, type InjectionKey, type Ref } from 'vue';

import type { LeadDetail } from '../../../shared/types';

export interface LeadContext {
  id: Ref<number>;
  lead: Ref<LeadDetail | null>;
  /** Nom de l'action en cours (boutons désactivés pendant ce temps) */
  busy: Ref<string | null>;
  /** Lance une action ; si elle renvoie la fiche, elle remplace la fiche affichée. Erreurs en toast. */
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

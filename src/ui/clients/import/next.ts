import { tr } from '../../../shared/i18n';
import type { Journey } from '../../../shared/outbox';

/** Où attendent les nouveaux clients : ceux qu'on appelle d'abord dans « Nouveaux », les autres dans « À faire » */
export const whereNext = (journey: Journey): { to: string; label: string } =>
  journey === 'call_first'
    ? { to: '/clients?filter=new', label: tr('Appeler les nouveaux') }
    : { to: '/clients?filter=todo', label: tr('Leur écrire') };

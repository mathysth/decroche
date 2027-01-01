import { tr } from '../../../shared/i18n';
import type { Journey } from '../../../shared/outbox';

/** Where new clients wait: those to call first in “New”, the others in “To do” */
export const whereNext = (journey: Journey): { to: string; label: string } =>
  journey === 'call_first'
    ? { to: '/clients?filter=new', label: tr('Appeler les nouveaux') }
    : { to: '/clients?filter=todo', label: tr('Leur écrire') };

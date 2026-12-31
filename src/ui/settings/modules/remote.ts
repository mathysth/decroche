/** Un module distant, dit avec des mots de tous les jours */
import type { ModulePermission } from '../../../shared/modules';
import { tr } from '../../../shared/i18n';

const PERMISSIONS: Record<ModulePermission, string> = {
  'lead:read': tr('lire le nom, la ville, le site et l’étape de tes clients'),
  'lead:contact': tr('lire leurs e-mails, leurs numéros et le nom de ton contact'),
  'lead:blocks': tr('afficher des blocs dans leurs infos'),
  events: tr('être prévenu de ce qui se passe : appels, e-mails, étapes'),
  'leads:supply': tr('proposer de nouveaux clients dans tes recherches'),
};
export const permissionLabel = (permission: ModulePermission): string => PERMISSIONS[permission];

export function hostOfModule(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** A remote module, described in everyday words */
import type { ModulePermission } from '../../../shared/modules';
import { tr } from '../../../shared/i18n';

const PERMISSIONS: Record<ModulePermission, string> = {
  'lead:read': tr('read your clients’ name, city, website and stage'),
  'lead:contact': tr('read their emails, phone numbers and your contact’s name'),
  'lead:blocks': tr('show blocks in their details'),
  events: tr('be told what happens: calls, emails, stages'),
  'leads:supply': tr('suggest new clients in your searches'),
};
export const permissionLabel = (permission: ModulePermission): string => PERMISSIONS[permission];

export function hostOfModule(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

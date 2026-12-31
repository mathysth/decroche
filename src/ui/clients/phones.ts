/** Les numéros d'un client : lequel composer, et comment. Au téléphone on appelle, à l'ordinateur on copie. */
import { contactNameOf } from '../../shared/contacts';
import { dialablePhone, formatPhone, phoneList } from '../../shared/phones';
import type { LeadDetail, LeadSummary } from '../../shared/types';
import { copyContact } from '../feedback';
import { displayPhone } from '../format';
import { mainPhoneHint } from '../modules/registry';
import { TOUCH_QUERY } from '../viewport';

export interface Phone {
  /** À composer */
  dial: string;
  /** À lire */
  label: string;
  /** À qui il est : « Anne » */
  name?: string;
  hint?: string;
}

/** Son premier numéro, avant que sa fiche soit chargée : la case peut en contenir plusieurs */
export function phoneOf(lead: Pick<LeadSummary, 'phone' | 'contactNames'>): Phone | null {
  const [first] = phoneList([lead.phone ?? '']);
  return first
    ? { dial: dialablePhone(first), label: displayPhone(first), name: contactNameOf(lead, first) }
    : null;
}

/** Tous ses numéros ; un module peut dire à quoi sert le premier */
export function phonesOf(lead: LeadDetail): Phone[] {
  const first = lead.record ? phoneList(lead.record.phones)[0] : undefined;
  const hint = first && mainPhoneHint(lead);
  const main = hint ? formatPhone(first, lead.record?.country) : null;
  const phones = lead.phonesToCall.map(({ dial, label }) => ({
    dial,
    label,
    name: contactNameOf(lead, dial),
    ...(hint && label === main ? { hint } : {}),
  }));
  const fallback = phoneOf(lead);
  return phones.length || !fallback ? phones : [fallback];
}

/** À appeler dans le clic lui-même : le presse-papiers demande le geste de l'utilisateur */
export function ring(phone: Phone): void {
  if (window.matchMedia(TOUCH_QUERY).matches) window.location.href = `tel:${phone.dial}`;
  else void copyContact('phone', phone.label);
}

/** A client's numbers: which one to dial, and how. On a phone you call, on a computer you copy. */
import { contactNameOf } from '../../shared/contacts';
import { dialablePhone, formatPhone, phoneList } from '../../shared/phones';
import type { LeadDetail, LeadSummary } from '../../shared/types';
import { copyContact } from '../feedback';
import { displayPhone } from '../format';
import { mainPhoneHint } from '../modules/registry';
import { TOUCH_QUERY } from '../viewport';

export interface Phone {
  /** To dial */
  dial: string;
  /** To read */
  label: string;
  /** Whose it is: “Anne” */
  name?: string;
  hint?: string;
}

/** Their first number, before their record is loaded: the slot may hold several */
export function phoneOf(lead: Pick<LeadSummary, 'phone' | 'contactNames'>): Phone | null {
  const [first] = phoneList([lead.phone ?? '']);
  return first
    ? { dial: dialablePhone(first), label: displayPhone(first), name: contactNameOf(lead, first) }
    : null;
}

/** All their numbers; a module can say what the first one is for */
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

/** Call within the click itself: the clipboard requires the user's gesture */
export function ring(phone: Phone): void {
  if (window.matchMedia(TOUCH_QUERY).matches) window.location.href = `tel:${phone.dial}`;
  else void copyContact('phone', phone.label);
}

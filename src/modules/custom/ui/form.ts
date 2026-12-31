/** Ce qu'on tape dans une fiche, et ce qui part au serveur : seulement ce qui a changé */
import { currentLocale, eurosInput, trServer, tr, quoted, withColon } from '../../../sdk/ui';

import { TITLE, type CustomField } from '../shared/definition';
import { isLinkedValue, type Entry, type EntryValue, type Linked } from '../shared/entries';
import { readText, checkValue, type Stored } from '../shared/values';

/** Un champ de texte pour presque tout ; une case, un client ou une personne gardent leur forme */
export type Typed = string | boolean | Linked | null;

export function typedOf(field: CustomField, value: EntryValue | undefined): Typed {
  if (isLinkedValue(value)) return value;
  if (field.type === 'client' || field.type === 'person') return null;
  if (field.type === 'boolean') return value === true;
  if (value === undefined) return '';
  if (field.type === 'amount') return eurosInput(Number(value));
  if (field.type === 'number')
    return currentLocale() === 'fr' ? String(value).replace('.', ',') : String(value);
  return String(value);
}

type Sent = Stored | null;
function sentOf(field: CustomField, typed: Typed): Sent {
  if (typeof typed === 'object') return typed?.id ?? null;
  if (typeof typed === 'boolean') return typed;
  const checked =
    field.type === 'choice' || field.type === 'long_text'
      ? checkValue(field, typed)
      : readText(field, typed);
  if (!checked.ok) throw new Error(`${withColon(quoted(field.label))} ${trServer(checked.reason)}`);
  if (checked.value === null && field.required)
    throw new Error(tr('Il manque {name}.', { name: quoted(field.label) }));
  return checked.value;
}

/** `entry` : celle qu'on modifie ; null pour une nouvelle */
export function changesOf(
  fields: readonly CustomField[],
  typed: Readonly<Record<string, Typed>>,
  entry: Entry | null,
): Record<string, Sent> {
  const changes: Record<string, Sent> = {};
  for (const field of fields) {
    const now = typed[field.id] ?? null;
    const before = typedOf(field, entry?.values[field.id]);
    if (entry && JSON.stringify(now) === JSON.stringify(before)) continue;
    const sent = sentOf(field, now);
    // Une case jamais cochée reste sans réponse
    if (!entry && (sent === null || sent === false) && field.id !== TITLE) continue;
    changes[field.id] = sent;
  }
  return changes;
}

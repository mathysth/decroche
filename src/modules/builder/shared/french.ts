/**
 * A module can be written in another language, with its French in `locales/fr.json`. The server, the database and the AI all
 * speak French: what `module.json` says to people is put into French as soon as it is read, and the screens translate it
 * back, like everything else the server says.
 */
import type { LocaleTexts } from '../../../sdk/shared.js';

type Texts = Readonly<Record<string, string>>;

/** Where module.json talks to people. Everything else is an id, a path or a pattern. */
const SPOKEN = new Set([
  'about',
  'ask',
  'check',
  'choices',
  'description',
  'empty',
  'examples',
  'help',
  'hint',
  'label',
  'no',
  'note',
  'opening',
  'outOfScope',
  'plural',
  'reason',
  'say',
  'short',
  'sized',
  'unclear',
  'unit',
  'words',
]);
/** `{ id: text }`, when they are not a list */
const NAMED = new Set(['actions', 'choices']);

function spoken(value: unknown, fr: Texts, key: string): unknown {
  if (typeof value === 'string') return SPOKEN.has(key) ? (fr[value] ?? value) : value;
  if (Array.isArray(value))
    return value.map((item) => spoken(item, fr, typeof item === 'string' ? key : ''));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([name, inner]) => [
      name,
      spoken(inner, fr, NAMED.has(key) && typeof inner === 'string' ? 'label' : name),
    ]),
  );
}

export const inFrench = <Manifest extends { name: string }>(
  manifest: Manifest,
  fr: Texts,
): Manifest => ({
  ...(spoken(manifest, fr, '') as Manifest),
  name: fr[manifest.name] ?? manifest.name,
});

/** From the French the server says to the text of the module, or to its own English */
export const backFromFrench = ({ fr, en = {} }: LocaleTexts): Texts | undefined =>
  fr && {
    ...Object.fromEntries(Object.entries(fr).map(([text, french]) => [french, en[text] ?? text])),
    ...en,
  };

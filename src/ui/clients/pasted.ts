/**
 * What you paste on the fly (a Google Maps listing, an e-mail signature) sorted into the right slots: site, e-mail,
 * number, city after a postal code, and the name for what remains on the first line.
 */
export interface Pasted {
  name: string;
  website: string;
  email: string;
  phone: string;
  city: string;
}

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const SITE =
  /\b(?:https?:\/\/|www\.)[^\s,;<>()]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:fr|com|net|org|eu|io|co|be|ch|ca|lu|uk|au|paris|studio|events?)\b(?:\/[^\s,;<>()]*)?/i;
/** On a single line: the postal code of the next line isn't the end of the number */
const PHONE = /(?:\+\d{1,3}|\b0)[\d \t\u00a0\u202f.()-]{7,}\d/;
const CITY = /\b\d{5}\s+([\p{L}][\p{L}'’ -]{1,60})/u;

export function readPasted(text: string): Pasted {
  let left = text;
  const take = (pattern: RegExp): string => {
    const found = left.match(pattern)?.[0] ?? '';
    if (found) left = left.replace(found, '\n');
    return found.trim();
  };
  // The e-mail address first: its domain looks like a site
  const email = take(EMAIL);
  const website = take(SITE).replace(/[.,]$/, '');
  const phone = take(PHONE);
  const city = left.match(CITY)?.[1]?.split(/[,\n]/)[0]?.trim() ?? '';
  const name =
    left
      .split(/\n/)
      .map((line) =>
        line
          .replace(/^(?:tél(?:éphone)?|phone|mail|e-?mail|site(?: web)?|web)\s*:?\s*$/i, '')
          .replace(/^[\s,;:|–—-]+|[\s,;:|–—-]+$/g, ''),
      )
      // A postal address isn't a name
      .find((line) => line.length > 1 && !/\b\d{5}\b/.test(line) && !/^\d+[\s,]/.test(line)) ?? '';
  return { name: name.slice(0, 120), website, email, phone, city };
}

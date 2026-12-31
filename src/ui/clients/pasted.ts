/**
 * Ce qu'on colle à la volée (une fiche Google Maps, une signature d'e-mail) rangé dans les bonnes cases : site, e-mail,
 * numéro, ville après un code postal, et le nom pour ce qui reste sur la première ligne.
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
/** Sur une seule ligne : le code postal de la ligne d'après n'est pas la fin du numéro */
const PHONE = /(?:\+\d{1,3}|\b0)[\d \t\u00a0\u202f.()-]{7,}\d/;
const CITY = /\b\d{5}\s+([\p{L}][\p{L}'’ -]{1,60})/u;

export function readPasted(text: string): Pasted {
  let left = text;
  const take = (pattern: RegExp): string => {
    const found = left.match(pattern)?.[0] ?? '';
    if (found) left = left.replace(found, '\n');
    return found.trim();
  };
  // L'adresse e-mail d'abord : son domaine ressemble à un site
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
      // Une adresse postale n'est pas un nom
      .find((line) => line.length > 1 && !/\b\d{5}\b/.test(line) && !/^\d+[\s,]/.test(line)) ?? '';
  return { name: name.slice(0, 120), website, email, phone, city };
}

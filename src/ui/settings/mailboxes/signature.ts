/**
 * Signature collée d'une autre messagerie : on garde sa mise en page (tableaux, couleurs, logo), rien qui s'exécute. Les
 * messageries retirent de toute façon le reste.
 */
const KEPT = new Set(
  'A B STRONG I EM U BR P DIV SPAN TABLE TBODY THEAD TR TD TH IMG HR UL OL LI FONT SMALL SUP H1 H2 H3 H4'.split(
    ' ',
  ),
);
/** Retirés avec ce qu'ils contiennent ; les autres balises inconnues laissent leur contenu */
const DROPPED = new Set(
  'SCRIPT STYLE HEAD TITLE META LINK IFRAME OBJECT EMBED TEMPLATE SVG'.split(' '),
);
const ATTRIBUTES = new Set(
  'style href src alt width height align valign cellpadding cellspacing border bgcolor color size face colspan rowspan'.split(
    ' ',
  ),
);
const SAFE_LINK = /^(?:https?:|mailto:|tel:)/i;
const SAFE_IMAGE = /^(?:https:|data:image\/(?:png|jpe?g|gif|webp);base64,)/i;
const UNSAFE_STYLE = /url\s*\(|expression|position|@import|^\s*(?:-|mso)/i;

export interface CleanSignature {
  html: string;
  /** Images que ses clients n'auraient pas pu voir : liées à la messagerie d'où vient la signature */
  lostImages: number;
}

/**
 * Une signature en HTML peut ranger ses styles à part (`<style>`) : beaucoup de messageries les ignorent. Chacun est posé sur
 * les éléments qu'il vise ; ce qui est écrit sur un élément garde le dessus.
 */
function inlineStyles(page: Document): void {
  const css = [...page.querySelectorAll('style')].map((style) => style.textContent).join('\n');
  if (!css.trim()) return;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  const given = new Map<Element, string>();
  for (const rule of sheet.cssRules) {
    if (!(rule instanceof CSSStyleRule)) continue;
    for (const element of page.body.querySelectorAll(rule.selectorText))
      given.set(element, `${given.get(element) ?? ''}${rule.style.cssText}`);
  }
  for (const [element, style] of given)
    element.setAttribute('style', style + (element.getAttribute('style') ?? ''));
}

/** Du code HTML copié tel quel, et non un texte mis en forme */
export const looksLikeHtml = (text: string): boolean =>
  /^\s*<(?:!doctype|!--|[a-z][a-z0-9]*[\s>/])[\s\S]*>\s*$/i.test(text);

export function cleanSignature(html: string): CleanSignature {
  const page = new DOMParser().parseFromString(html, 'text/html');
  inlineStyles(page);
  const { body } = page;
  let lostImages = 0;
  const comments = document.createTreeWalker(body, NodeFilter.SHOW_COMMENT);
  const found: Node[] = [];
  while (comments.nextNode()) found.push(comments.currentNode);
  for (const comment of found) comment.parentNode?.removeChild(comment);

  for (const element of [...body.querySelectorAll('*')]) {
    const tag = element.tagName.toUpperCase();
    if (DROPPED.has(tag)) {
      element.remove();
      continue;
    }
    if (!KEPT.has(tag)) {
      element.replaceWith(...element.childNodes);
      continue;
    }
    if (tag === 'IMG' && !SAFE_IMAGE.test(element.getAttribute('src')?.trim() ?? '')) {
      element.remove();
      lostImages += 1;
      continue;
    }
    for (const { name, value } of [...element.attributes]) {
      if (!ATTRIBUTES.has(name) || (name === 'href' && !SAFE_LINK.test(value.trim())))
        element.removeAttribute(name);
      else if (name === 'style')
        element.setAttribute(
          'style',
          value
            // Un « ; » dans une adresse data: ne compte pas : la règle part en entier avec son url()
            .split(/;(?![^(]*\))/)
            .filter((rule) => rule.trim() && !UNSAFE_STYLE.test(rule))
            .join(';'),
        );
    }
  }
  const empty = !body.textContent?.trim() && !body.querySelector('img');
  return { html: empty ? '' : body.innerHTML.trim(), lostImages };
}

const LOGO_WIDTH = 320;
/** Un logo prêt à partir : réduit au double de sa taille affichée, pour rester net sans alourdir chaque e-mail */
export async function logoHtml(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const width = Math.min(bitmap.width, LOGO_WIDTH);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.round((bitmap.height * width) / bitmap.width);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const shown = Math.round(width / 2);
  return `<img src="${canvas.toDataURL('image/png')}" width="${shown}" alt="">`;
}

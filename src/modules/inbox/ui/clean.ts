/**
 * Un e-mail reçu, prêt à être montré à part de la page. Trois barrières : ce qui pourrait agir est retiré ici, le cadre
 * n'exécute aucun script (`sandbox`), et sa propre règle de sécurité ne laisse rien venir du web, sauf les images quand on
 * les demande. Une image distante dit à l'expéditeur qu'on a ouvert son message.
 */
const DROPPED =
  'script, noscript, meta, base, link, title, iframe, frame, object, embed, applet, template, svg, math, audio, video, input, button, select, textarea';
const SAFE_LINK = /^(?:https?:|mailto:|tel:)/i;
const REMOTE = /^(?:https?:)?\/\//i;
const REMOTE_STYLE = /url\(\s*['"]?\s*(?:https?:)?\/\//i;

export interface CleanMail {
  page: string;
  /** Des images attendent d'être demandées */
  hasRemoteImages: boolean;
}

const BASE_STYLE =
  'body{margin:0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1f2328;overflow-wrap:break-word}';
/** Après les styles du message : la hauteur se mesure sur son contenu, et rien ne dépasse à cause d'une image */
const LAST_STYLE =
  'html,body{height:auto!important;min-height:0!important}body{display:flow-root!important}img{max-width:100%!important}pre{white-space:pre-wrap}';

export function cleanMail(html: string, showImages: boolean): CleanMail {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const element of doc.querySelectorAll(DROPPED)) element.remove();
  let hasRemoteImages = false;

  for (const element of doc.querySelectorAll('*')) {
    for (const { name, value } of [...element.attributes]) {
      const text = value.trim();
      if (name.startsWith('on') || name === 'srcset' || name === 'ping' || name === 'action')
        element.removeAttribute(name);
      else if (name === 'href' && !SAFE_LINK.test(text)) element.removeAttribute(name);
      else if (name === 'src' || name === 'background') {
        if (REMOTE.test(text)) {
          hasRemoteImages = true;
          if (showImages)
            element.setAttribute(name, text.replace(/^(?:https?:)?\/\//i, 'https://'));
          else element.removeAttribute(name);
        } else if (!/^data:image\//i.test(text)) element.removeAttribute(name);
      } else if (name === 'style' && REMOTE_STYLE.test(text)) hasRemoteImages = true;
    }
    if (element.hasAttribute('href')) {
      element.setAttribute('target', '_blank');
      element.setAttribute('rel', 'noopener noreferrer');
    }
  }
  const styles = [...doc.querySelectorAll('style')];
  if (styles.some((style) => REMOTE_STYLE.test(style.textContent ?? ''))) hasRemoteImages = true;
  const head = styles
    .filter((style) => doc.head.contains(style))
    .map((style) => style.outerHTML)
    .join('');
  const policy = `default-src 'none'; style-src 'unsafe-inline'; img-src data:${showImages ? ' https:' : ''}`;
  return {
    hasRemoteImages,
    page: `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="referrer" content="no-referrer"><style>${BASE_STYLE}</style>${head}<style>${LAST_STYLE}</style></head>${doc.body.outerHTML}</html>`,
  };
}

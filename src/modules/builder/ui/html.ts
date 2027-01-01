/**
 * HTML written by someone else, ready to be shown apart (the kit's <Html>). Three barriers: what could act is removed
 * here, its frame runs no script (`sandbox`), and its own security policy lets nothing come from the web. A remote
 * image would tell the sender their message was opened: it only gets in already read, as `data:`.
 */
const DROPPED =
  'script, noscript, meta, base, link, title, iframe, frame, object, embed, applet, template, svg, math, audio, video, input, button, select, textarea';
const SAFE_LINK = /^(?:https?:|mailto:|tel:)/i;
const REMOTE = /^(?:https?:)?\/\//i;
const REMOTE_STYLE = /url\(\s*(['"]?)((?:https?:)?\/\/[^'")]+)\1\s*\)/gi;

const POLICY = "default-src 'none'; style-src 'unsafe-inline'; img-src data:";
const BASE_STYLE =
  'body{margin:0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1f2328;overflow-wrap:break-word}';
/** After the message's styles: the height is measured on its content, and nothing overflows because of an image */
const LAST_STYLE =
  'html,body{height:auto!important;min-height:0!important}body{display:flow-root!important}img{max-width:100%!important}pre{white-space:pre-wrap}';

export function cleanHtml(
  html: string,
  images: Record<string, string>,
): { page: (zoom: number) => string; remote: string[] } {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const element of doc.querySelectorAll(DROPPED)) element.remove();
  const remote = new Set<string>();
  const imageOf = (url: string): string | null => {
    remote.add(url);
    return images[url]?.startsWith('data:image/') ? images[url] : null;
  };
  const styled = (css: string) =>
    css.replace(REMOTE_STYLE, (_, __, url: string) => {
      const image = imageOf(url.trim());
      return image ? `url("${image}")` : 'none';
    });

  for (const element of doc.querySelectorAll('*')) {
    for (const { name, value } of [...element.attributes]) {
      const text = value.trim();
      if (name.startsWith('on') || name === 'srcset' || name === 'ping' || name === 'action')
        element.removeAttribute(name);
      else if (name === 'href' && !SAFE_LINK.test(text)) element.removeAttribute(name);
      else if (name === 'src' || name === 'background') {
        const image = REMOTE.test(text) ? imageOf(text) : text;
        if (image && /^data:image\//i.test(image)) element.setAttribute(name, image);
        else element.removeAttribute(name);
      } else if (name === 'style') element.setAttribute(name, styled(value));
    }
    if (element.hasAttribute('href')) {
      element.setAttribute('target', '_blank');
      element.setAttribute('rel', 'noopener noreferrer');
    }
  }
  const styles = [...doc.querySelectorAll('style')];
  for (const style of styles) style.textContent = styled(style.textContent ?? '');
  const head = styles
    .filter((style) => doc.head.contains(style))
    .map((style) => style.outerHTML)
    .join('');
  return {
    remote: [...remote],
    page: (zoom) =>
      `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}"><meta name="referrer" content="no-referrer"><style>${BASE_STYLE}</style>${head}<style>${LAST_STYLE}${zoom < 1 ? `body{zoom:${zoom}!important}` : ''}</style></head>${doc.body.outerHTML}</html>`,
  };
}

const SMALLEST = 0.55;
/**
 * A module's isolated page cannot measure a frame inside itself: we do it here, off screen. A message wider than the
 * room shrinks, as on a phone; too wide, it scrolls sideways.
 */
export async function layHtml(html: string, images: Record<string, string>, width: number) {
  const { page, remote } = cleanHtml(html, images);
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = `position:fixed;top:0;left:-20000px;visibility:hidden;border:0;width:${width}px;height:600px`;
  frame.srcdoc = page(1);
  try {
    await new Promise((resolve) => {
      frame.onload = resolve;
      document.body.append(frame);
    });
    const { body } = frame.contentDocument!;
    const zoom = Math.max(SMALLEST, Math.min(1, frame.clientWidth / body.scrollWidth));
    body.style.setProperty('zoom', String(zoom), 'important');
    const wide = body.scrollWidth * zoom > frame.clientWidth + 2;
    return {
      page: page(zoom),
      height: Math.ceil(body.getBoundingClientRect().height) + (wide ? 18 : 0),
      remote,
    };
  } finally {
    frame.remove();
  }
}

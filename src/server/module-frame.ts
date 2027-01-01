/**
 * The page where the interface of a module written in the application runs. The browser isolates it (`sandbox`): it has
 * no session, no access to the surrounding page, no network. Everything it reads or changes goes through the core,
 * which it talks to via messages to the surrounding page. Nothing here depends on who is signed in.
 */
export const MODULE_FRAME = '/module-frame.html';

/**
 * `unsafe-eval`: the module's code arrives by message. Harmless for the rest, since this page can only reach what it is
 * sent; `connect-src 'none'` and the absence of external images prevent it from getting data out. The host is written
 * next to 'self': in an isolated page, some browsers do not recognize 'self'. It has already been checked (hostGuard).
 * `opensSites`: it has the “web” permission, so a link in an email can open in a new tab.
 */
export function moduleFramePolicy(host: string, opensSites: boolean): string {
  const own = /^[a-z0-9.:[\]-]+$/i.test(host) ? `'self' ${host}` : "'self'";
  return [
    "default-src 'none'",
    `script-src ${own} 'unsafe-eval'`,
    `style-src ${own} 'unsafe-inline'`,
    `font-src ${own} data:`,
    'img-src data: blob:',
    "connect-src 'none'",
    // `allow-forms` lets a form call the module's code; sending it to an address remains impossible
    "form-action 'none'",
    "base-uri 'none'",
    "frame-ancestors 'self'",
    // Opened on its own, it stays isolated: nobody can make it run code in the application's name
    `sandbox allow-scripts allow-forms allow-modals allow-downloads${opensSites ? ' allow-popups allow-popups-to-escape-sandbox' : ''}`,
  ].join('; ');
}

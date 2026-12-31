/**
 * La page où tourne l'interface d'un module écrit dans l'application. Le navigateur l'isole (`sandbox`) : elle n'a ni
 * session, ni accès à la page autour, ni réseau. Tout ce qu'elle lit ou change passe par le core, dont elle parle à la
 * page autour par messages. Rien d'ici ne dépend de qui est connecté.
 */
export const MODULE_FRAME = '/module-frame.html';

/**
 * `unsafe-eval` : le code du module arrive par message. Sans danger pour le reste, puisque cette page ne peut atteindre
 * que ce qu'on lui envoie ; `connect-src 'none'` et l'absence d'image extérieure l'empêchent de faire sortir une donnée.
 * L'hôte est écrit à côté de 'self' : dans une page isolée, certains navigateurs ne reconnaissent pas 'self'. Il a déjà été
 * vérifié (hostGuard).
 * `opensSites` : il a la permission « web », un lien d'un e-mail peut donc s'ouvrir dans un nouvel onglet.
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
    // `allow-forms` laisse un formulaire appeler le code du module ; l'envoyer à une adresse reste impossible
    "form-action 'none'",
    "base-uri 'none'",
    "frame-ancestors 'self'",
    // Ouverte toute seule, elle reste isolée : personne ne peut lui faire exécuter du code au nom de l'application
    `sandbox allow-scripts allow-forms allow-modals allow-downloads${opensSites ? ' allow-popups allow-popups-to-escape-sandbox' : ''}`,
  ].join('; ');
}
